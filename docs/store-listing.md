# Chrome Web Store listing: CoxAdBlocker

Text for the Chrome Web Store developer dashboard. Copy each field into the matching box.

## Name

CoxAdBlocker

## Summary (max 132 characters)

Blocks ads, trackers, cookie pop-ups, newsletter pop-ups and autoplay videos. Pick and block any page element yourself.

## Category

Tools (or Productivity)

## Detailed description

CoxAdBlocker removes ads, trackers and the pop-ups that get in the way of reading and watching, and lets you remove anything else yourself with a click.

WHAT IT BLOCKS
• Ads and trackers: uses the well-known EasyList and EasyPrivacy filter lists plus a built-in list of ad and tracker domains, and hides the empty boxes ads leave behind.
• YouTube ads: removes ad data from YouTube pages, skips ads that still start and hides ad banners. YouTube changes often, so this is best effort.
• Cookie pop-ups: hides cookie consent banners, clicks "Reject" on common consent tools, and gives scrolling back.
• Newsletter and "don't leave" pop-ups: hides sign-up and discount take-overs and exit-intent pop-ups. Dialogs you open yourself are left alone.
• Autoplay videos: videos wait until you click on the page.
• Twitch: hides ad banners and overlays around the player. An experimental option, off by default, tries to play a clean copy of the stream during ad breaks and may not always work.

BLOCK ANY ELEMENT YOURSELF
Click "Block an element on this page", click the thing you want gone, press Preview to check it, then Block. Your rule is saved for that site and can be edited or deleted in Settings.

STAYS UP TO DATE
Filter lists update automatically in the background (every 6 hours, 12 hours, 24 hours or 3 days) or whenever you press "Update lists". Only filter data is downloaded, never code.

YOU STAY IN CONTROL
• One switch turns everything off; one switch pauses blocking on the current site.
• Separate switches for cookie pop-ups, newsletter pop-ups, autoplay and YouTube.
• Your own custom filters, in standard Adblock syntax or as plain domains.
• A counter on the toolbar icon showing how many requests were blocked on the page.
• A clean settings page with a light and dark theme.

PRIVATE BY DESIGN
CoxAdBlocker has no account, no analytics and no tracking. Your settings and custom rules stay in your browser. The only requests it makes itself are downloads of the public filter lists from easylist.to and raw.githubusercontent.com. Full policy: https://github.com/Sunuba/CoxAdBlocker/blob/main/PRIVACY.md

Open source: https://github.com/Sunuba/CoxAdBlocker

CREDITS
Filter lists by EasyList and uBlock Origin (uAssets), each under its own license.

NOTES
Blocking ads on some sites, including YouTube, may go against those sites' terms of service. Some pages that rely on trackers may not work until you pause blocking on them.

## Single purpose

CoxAdBlocker has one purpose: to block ads, trackers and distracting pop-ups on the web pages you visit and to let you hide page elements you choose.

## Permission justifications

| Permission | Justification |
|---|---|
| `declarativeNetRequest` | Blocks requests to ad and tracker servers using the bundled and updated filter rules. |
| `webRequest` | Used in observe-only mode (no blocking) to detect which requests failed because they were blocked, so the extension can show how many were blocked. Request contents and addresses are not recorded or sent anywhere. |
| `storage` | Saves the user's settings, paused sites, custom filters and counters locally in the browser. |
| `scripting` | Injects the stylesheets that hide ads and pop-ups, and injects the element picker when the user clicks "Block an element". |
| `webNavigation` | Detects when a page (or frame) starts loading so the hiding rules can be applied right away, and resets the per-page counter. |
| `tabs` | Reads the address of the active tab to show the site name in the popup, to pause blocking per site, and to reload the tab after a change. |
| `alarms` | Schedules the periodic background update of the filter lists. |
| Host permission (all websites) | Ads, pop-ups and autoplaying videos can appear on any site, so the hiding and distraction-blocking scripts must be able to run on every site the user visits. The extension also downloads its filter lists from easylist.to and raw.githubusercontent.com. No page content is collected or transmitted. |

## Remote code

The extension does **not** use remotely hosted code. All JavaScript ships inside the extension package. It downloads only data (filter-list text), which is parsed into blocking rules and CSS selectors.

## Data usage disclosures

- Personally identifiable information: **not collected**
- Health, financial, authentication, personal communications, location, web history, user activity, website content: **not collected**
- Data is not sold or transferred to third parties, not used for purposes unrelated to the extension's single purpose, and not used for creditworthiness or lending.
- Privacy policy URL: https://github.com/Sunuba/CoxAdBlocker/blob/main/PRIVACY.md

## Suggested screenshots (1280x800 or 640x400)

1. Settings page (`docs/settings.png`), cropped to the Distractions and General sections
2. The popup with the blocked counter
3. The element picker panel highlighting an ad, before and after Block
4. A news site with and without CoxAdBlocker

## Before you submit

- **Block counter:** since 0.8.1 the counter uses `webRequest.onErrorOccurred` instead of an unpacked-only API. Check on a packaged build that the badge and popup count still work before relying on them in screenshots.
- **Review scope:** access to all websites and an ad-blocking extension that handles YouTube get closer review. Expect questions about the YouTube handling, and be ready to explain that it only removes ad data and hides ad elements.
- **Testing:** the autoplay blocking, pop-up detection and element picker were not fully tested in a real Chrome browser. Test them before submitting.
- **Packaging:** zip the extension folder (without `README.md`, `docs/` and `tools/`) and check that no `_metadata` folder is included.
