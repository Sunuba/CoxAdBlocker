# CoxAdBlocker Privacy Policy

_Effective date: 13 December 2026_

CoxAdBlocker is a browser extension that blocks ads, trackers and web distractions. It is built so that your browsing stays on your device.

## Summary

- CoxAdBlocker does **not** collect, store on a server, sell or share any personal data.
- It has **no accounts, no analytics, no telemetry and no tracking** of any kind.
- Your settings, counters and custom rules stay in your browser's local extension storage.
- The only network requests the extension makes on its own are downloads of public filter lists.

## What the extension does with your data

### Pages you visit
To hide ads and pop-ups, the extension runs on the pages you open. It looks at the page's structure on your device (for example, to find ad boxes, cookie banners, pop-ups and videos). **None of this information is sent anywhere.** The extension does not record your browsing history, page contents, form entries or passwords.

Blocking of network requests is done by the browser itself using the extension's rules. The extension does not read the content of your web traffic.

### Data stored on your device
The extension keeps the following in your browser's local extension storage:

| Data | Purpose |
|---|---|
| Your switches (on/off, YouTube, cookie, pop-up and autoplay settings, update interval) | Remember your settings |
| Sites where you paused blocking | Skip blocking on those sites |
| Custom filters and elements you chose to block (website name plus a CSS selector) | Apply your own rules |
| Total blocked counter and per-tab counters | Show how many requests were blocked |
| Downloaded filter-list changes, list versions and the time of the last update | Keep the filters up to date |

This data never leaves your device. It is removed when you uninstall the extension. You can also clear it from the settings page (for example, reset the counter or delete custom filters).

### Network requests made by the extension
To keep its filter lists current, the extension downloads public text files from:

- `easylist.to` (EasyList and EasyPrivacy)
- `raw.githubusercontent.com` (uBlock Origin's public filter lists)

If you turn on the experimental Twitch option "Swap ad streams", the extension's script in the Twitch page also asks Twitch's own servers (`gql.twitch.tv` and `usher.ttvnw.net`) for an alternate copy of the stream you are watching. These are the same servers Twitch's player already talks to, the requests are made from the Twitch page itself, and they contain only the channel name you are watching. The option is off by default.

These requests contain no personal information from the extension. As with any website request, those servers can see your IP address and the time of the request, and they are operated by third parties under their own policies. You can turn automatic updates off in Settings; the extension keeps working with the lists bundled in it. Only filter data is downloaded, never executable code.

## Permissions and why they are needed

| Permission | Why |
|---|---|
| `declarativeNetRequest` | Block requests to ad and tracker servers |
| `webRequest` | Observe (never block, change or store) which requests failed because they were blocked, so the extension can count them. Request contents and addresses are not recorded. |
| `storage` | Save your settings, counters and custom filters locally |
| `scripting`, `webNavigation` | Apply element-hiding rules when a page loads, and start the element picker when you ask |
| `tabs` | Show the current site in the popup and reload the tab after you change a site setting |
| `alarms` | Schedule background list updates |
| Access to all websites | Hide ads, pop-ups and autoplaying videos on any site you visit, and download the lists |

## Third parties

CoxAdBlocker does not send data to any third party and uses no third-party analytics or advertising services. The filter lists it uses are created by [EasyList](https://easylist.to/) and [uBlock Origin](https://github.com/uBlockOrigin/uAssets).

## Children

The extension does not collect personal information from anyone, including children.

## Changes to this policy

If the extension's data handling changes, this policy will be updated in this repository and the effective date above will change. The history of changes is visible in the repository's commit log.

## Contact

Questions or concerns can be raised by opening an issue at https://github.com/Sunuba/CoxAdBlocker/issues.
