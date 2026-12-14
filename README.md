# Strict Blocker

By Khwaja Shahzaib.

A personal Chrome extension (Manifest V3) that blocks ads, trackers, popups and adult content as aggressively as possible, while hiding itself from websites' anti-adblock scripts.

## Install (load unpacked)

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and pick this folder (`strict-blocker`, the one that contains `manifest.json`).
4. Pin it: click the puzzle-piece icon in the toolbar, then the pin next to **Strict Blocker**.

After you change any file, click the reload arrow on the extension's card in `chrome://extensions`.

Chrome may show a banner about developer-mode extensions on startup. That's normal for unpacked extensions; just close it.

## What it blocks

| Layer | How | Where |
|---|---|---|
| Ad, tracker, malware and popunder domains (~43,000) | Network rules, every request type incl. page loads | `rules/ads.json` |
| Generic ad URLs (`/pagead/`, `/adserver/`, `prebid`, `popunder`, ...) | Network rules | `rules/ads.json` |
| Adult sites (~48,000 domains + keyword match on the site name) | Redirects to a "blocked" page | `rules/adult.json` |
| SafeSearch | Forces Google `safe=active`, Bing `adlt=strict`, DuckDuckGo `kp=1`, Yahoo, and YouTube Restricted Mode | `rules/safesearch.json` |
| Ad boxes left on the page | Hidden with CSS (Google ads, Taboola/Outbrain, YouTube, search ads, Reddit/X promoted posts, ...) | `content/cosmetic.css` |
| Popups | Blocks `window.open` calls not triggered by a click | `content/stealth.js` |
| YouTube video ads | Removes the ad schedule from YouTube's video data so most ads never load | `content/yt-noads.js` |
| Video ads that still play (YouTube and other sites' players: Google IMA, JW Player, Video.js, ...) | Clicks "Skip Ad" as soon as it appears, fast-forwards and mutes the ad, then restores your volume and speed. Also removes YouTube's "ad blockers not allowed" popup | `content/cosmetic.js` |
| "Disable your ad blocker" walls | Removes the overlay and unlocks scrolling | `content/cosmetic.js` |

## How it stays hidden from anti-adblock scripts

- **No visible footprint.** The CSS is injected by Chrome itself, not as a `<style>` tag, so pages can't find it.
- **Bait elements look normal.** Detectors create fake ad boxes (`.adsbox`, `.ad-banner`, ...) and check if they were hidden. For those elements, size and style checks report a normal, visible box.
- **Fake ad scripts.** Instead of blocking AdSense, Google Publisher Tag, Google Analytics and bait files like `ads.js`, the extension serves harmless stand-ins (`surrogates/`) so the page sees them "load".
- **Detector libraries neutralized.** FuckAdBlock, BlockAdBlock and SniffAdBlock always report "no ad blocker".
- **Patched functions look native.** Anything the extension wraps still prints `[native code]`.
- **Popups fail quietly.** A blocked popup returns a fake window instead of `null`, so sites can't tell.

No blocker is 100% undetectable. Some big sites (YouTube especially) change their checks often. If a site still complains, pause the extension on that site.

## The popup

- **Main switch** (top right): turns everything off or on.
- **Pause on this site**: turns off ad blocking for the current site and reloads it. Adult blocking and SafeSearch stay on even on paused sites.
- **Block adult & vulgar sites**, **Force SafeSearch & YouTube Restricted**, **Stealth**: individual switches.
- **Paused sites**: see, add or remove paused sites.
- The number on the icon is how many things were blocked on the current page.

## Updating the block lists

The lists come from [StevenBlack/hosts](https://github.com/StevenBlack/hosts) (ads + malware, and the porn-only list), plus the hand-picked domains in `tools/extra_ads.txt` and `tools/extra_adult.txt`.

To refresh them (needs Python 3):

```
cd strict-blocker
python tools/build_rules.py
```

Then reload the extension in `chrome://extensions`. To block an extra domain, add it to one of the `tools/extra_*.txt` files and run the script again.

## If a site breaks

Strict blocking will sometimes break a login, video player, payment page or comment box. Click the icon and choose **Pause on this site**. If it's a domain that should never be blocked, remove it from the lists by adding it to `NEVER_BLOCK` in `tools/build_rules.py` and rebuilding.

## Limits

- Adult blocking works by site, not by image. It can't detect a single explicit image on a normal site (SafeSearch and YouTube Restricted Mode help there).
- Ads served from the same server as the site's content (like YouTube's) can't be blocked by network rules; the extension hides or skips them on the page instead.
- Incognito: enable **Allow in Incognito** on the extension's details page if you want it there too.

## Files

```
manifest.json          extension definition
background.js          applies settings: rulesets, allowlist, page scripts, badge
rules/*.json           generated network rules (don't edit by hand)
content/cosmetic.css   element hiding
content/cosmetic.js    anti-adblock wall remover, YouTube ad skipper
content/stealth.js     anti-detection + popup blocker (runs in the page)
surrogates/*.js        harmless stand-ins for ad/analytics scripts
popup/                 toolbar popup
blocked.html           page shown for blocked adult sites
tools/                 list builder and extra domain lists
```
