#!/usr/bin/env python3
"""
Builds the declarativeNetRequest rulesets for Strict Blocker.

Usage (from the extension folder):
    python tools/build_rules.py                 # downloads the latest lists
    python tools/build_rules.py --ads FILE --adult FILE   # use local hosts files

Sources (hosts-file format):
    ads/trackers/malware : https://github.com/StevenBlack/hosts
    adult                : StevenBlack "porn-only" extension
Plus the hand-curated lists in tools/extra_*.txt.
"""
import argparse
import json
import os
import re
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RULES = os.path.join(ROOT, "rules")

ADS_URL = "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts"
ADULT_URL = "https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts"

DOMAIN_RE = re.compile(r"^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z]{2,63}$")
SKIP = {"localhost", "localhost.localdomain", "local", "broadcasthost", "0.0.0.0", "ip6-localhost"}

# Never block these, even if a list contains them (would break the web too badly).
NEVER_BLOCK = {
    "google.com", "www.google.com", "youtube.com", "www.youtube.com", "gstatic.com",
    "googleapis.com", "ajax.googleapis.com", "fonts.googleapis.com", "fonts.gstatic.com",
    "cloudflare.com", "cdnjs.cloudflare.com", "jsdelivr.net", "cdn.jsdelivr.net",
    "unpkg.com", "github.com", "githubusercontent.com", "microsoft.com", "apple.com",
    "amazon.com", "amazonaws.com", "akamaihd.net", "facebook.com", "www.facebook.com",
    "twitter.com", "x.com", "reddit.com", "www.reddit.com", "wikipedia.org",
}

ALL_SUB_TYPES = [
    "sub_frame", "stylesheet", "script", "image", "font", "object",
    "xmlhttprequest", "ping", "csp_report", "media", "websocket", "webtransport",
    "webbundle", "other",
]

CHUNK = 4000  # domains per rule (requestDomains); keeps each rule small


def read_hosts(text):
    out = set()
    for line in text.splitlines():
        line = line.split("#", 1)[0].strip().lower()
        if not line:
            continue
        parts = line.split()
        host = parts[1] if len(parts) >= 2 and parts[0] in ("0.0.0.0", "127.0.0.1", "::1") else parts[0]
        host = host.strip(".")
        if host in SKIP or host in NEVER_BLOCK:
            continue
        if DOMAIN_RE.match(host):
            out.add(host)
    return out


def load(src, url):
    if src:
        with open(src, encoding="utf-8", errors="ignore") as f:
            return f.read()
    print("downloading", url)
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read().decode("utf-8", "ignore")


def read_extra(name):
    path = os.path.join(HERE, name)
    if not os.path.exists(path):
        return set()
    with open(path, encoding="utf-8") as f:
        return read_hosts(f.read())


def collapse(domains):
    """requestDomains also matches subdomains, so drop entries covered by a parent."""
    ds = set(domains)
    keep = []
    for d in sorted(ds):
        parts = d.split(".")
        if any(".".join(parts[i:]) in ds for i in range(1, len(parts) - 1)):
            continue
        keep.append(d)
    return keep


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def ads_rules(domains):
    rules, rid = [], 1
    # 1) Surrogates: replace common ad/analytics scripts with harmless stand-ins
    #    so pages that expect them don't break or detect blocking. Priority 3.
    surrogates = [
        ("||pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", "/surrogates/adsbygoogle.js"),
        ("||securepubads.g.doubleclick.net/tag/js/gpt.js", "/surrogates/gpt.js"),
        ("||www.googletagservices.com/tag/js/gpt.js", "/surrogates/gpt.js"),
        ("||google-analytics.com/analytics.js", "/surrogates/analytics.js"),
        ("||www.google-analytics.com/analytics.js", "/surrogates/analytics.js"),
        ("||googletagmanager.com/gtm.js", "/surrogates/noop.js"),
        ("||googletagmanager.com/gtag/js", "/surrogates/noop.js"),
        # Classic anti-adblock "bait" scripts: let them "load" so the page thinks ads work.
        ("/ads.js", "/surrogates/bait.js"),
        ("/adframe.js", "/surrogates/bait.js"),
        ("/advertisement.js", "/surrogates/bait.js"),
        ("/advertising.js", "/surrogates/bait.js"),
        ("/ads-prebid.js", "/surrogates/bait.js"),
        ("/fuckadblock.js", "/surrogates/bait.js"),
        ("/blockadblock.js", "/surrogates/bait.js"),
    ]
    for url, path in surrogates:
        rules.append({
            "id": rid, "priority": 3,
            "action": {"type": "redirect", "redirect": {"extensionPath": path}},
            "condition": {"urlFilter": url, "resourceTypes": ["script"]},
        })
        rid += 1

    # 2) Generic ad-path patterns (third-party and first-party). Priority 1.
    generic = [
        "/adserver/", "/adserve/", "/ad-server/", "/adsystem/", "/pagead/", "/adbanner",
        "/ad_banner", "/advertisements/", "/ad-unit", "/adunit", "popunder", "pop-under",
        "/popads", "/adsense/", "/prebid", "prebid.js", "/ads/banner", "/sponsored-ads",
        "/adrequest", "/adview", "/adclick", "/ad_click", "/clickserve", "/vast.xml",
        "/vpaid", "/adzone", "/adtag", "/ad-tag", "/adx/", "/openx/", "/revive/www/delivery",
    ]
    for pat in generic:
        rules.append({
            "id": rid, "priority": 1, "action": {"type": "block"},
            "condition": {"urlFilter": pat, "resourceTypes": ALL_SUB_TYPES},
        })
        rid += 1

    # 3) Domain blocks: ad, tracker, malware, popunder networks. All request types,
    #    including top-level navigation (stops popunders/redirect ads). Priority 1.
    for part in chunks(domains, CHUNK):
        rules.append({
            "id": rid, "priority": 1, "action": {"type": "block"},
            "condition": {"requestDomains": part},
        })
        rid += 1
    return rules


ADULT_KEYWORDS = (
    "porn|xxx|xvideo|xnxx|xhamster|redtube|youporn|hentai|brazzers|onlyfans|"
    "chaturbate|livejasmin|stripchat|bongacams|camsoda|rule34|nsfw|e-hentai|"
    "nhentai|spankbang|eporner|tube8|beeg|motherless|fapello|fansly|erome|"
    "sexcam|sexchat|freesex|sextube|sexvideo|nudes|milf|camgirl"
)


def adult_rules(domains):
    rules, rid = [], 1
    blocked_page = {"type": "redirect", "redirect": {"extensionPath": "/blocked.html"}}
    # Priority 200: beats the per-site allowlist (100), so adult sites stay blocked.
    for part in chunks(domains, CHUNK):
        rules.append({"id": rid, "priority": 200, "action": blocked_page,
                      "condition": {"requestDomains": part, "resourceTypes": ["main_frame"]}})
        rid += 1
        rules.append({"id": rid, "priority": 200, "action": {"type": "block"},
                      "condition": {"requestDomains": part, "resourceTypes": ALL_SUB_TYPES}})
        rid += 1
    # Keyword match on the host name, for adult sites not in the list.
    host_re = r"^https?://[^/?#]*(" + ADULT_KEYWORDS + r")[^/?#]*([/?#]|$)"
    rules.append({"id": rid, "priority": 200, "action": blocked_page,
                  "condition": {"regexFilter": host_re, "isUrlFilterCaseSensitive": False,
                                "resourceTypes": ["main_frame"]}})
    rid += 1
    rules.append({"id": rid, "priority": 200, "action": {"type": "block"},
                  "condition": {"regexFilter": host_re, "isUrlFilterCaseSensitive": False,
                                "resourceTypes": ["sub_frame", "image", "media", "script"]}})
    rid += 1
    return rules


def safesearch_rules():
    rules, rid = [], 1

    def force(regex, domains, key, value):
        nonlocal rid
        # Allow (stop) once the param is present, so we don't redirect forever.
        rules.append({"id": rid, "priority": 301, "action": {"type": "allow"},
                      "condition": {"urlFilter": f"{key}={value}", "requestDomains": domains,
                                    "resourceTypes": ["main_frame"]}})
        rid += 1
        rules.append({"id": rid, "priority": 300,
                      "action": {"type": "redirect", "redirect": {"transform": {
                          "queryTransform": {"addOrReplaceParams": [{"key": key, "value": value}]}}}},
                      "condition": {"regexFilter": regex, "requestDomains": domains,
                                    "resourceTypes": ["main_frame"]}})
        rid += 1

    google = ["google.com", "google.co.uk", "google.ca", "google.com.pk", "google.co.in",
              "google.de", "google.fr", "google.es", "google.it", "google.com.au",
              "google.ae", "google.com.sa", "google.nl", "google.pl", "google.com.br"]
    force(r"^https?://www\.google\.[a-z.]+/(search|images)\?", google, "safe", "active")
    force(r"^https?://(www\.)?bing\.com/(search|images|videos)", ["bing.com"], "adlt", "strict")
    force(r"^https?://(html\.|www\.)?duckduckgo\.com/", ["duckduckgo.com"], "kp", "1")
    force(r"^https?://search\.yahoo\.com/search", ["search.yahoo.com"], "vm", "r")

    # YouTube Restricted Mode via the official header.
    rules.append({"id": rid, "priority": 300,
                  "action": {"type": "modifyHeaders", "requestHeaders": [
                      {"header": "YouTube-Restrict", "operation": "set", "value": "Strict"}]},
                  "condition": {"requestDomains": ["youtube.com", "youtube-nocookie.com",
                                                   "youtubei.googleapis.com"],
                                "resourceTypes": ["main_frame", "sub_frame", "xmlhttprequest"]}})
    rid += 1
    return rules


def write(name, rules):
    path = os.path.join(RULES, name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rules, f, separators=(",", ":"))
    print(f"{name}: {len(rules)} rules, {os.path.getsize(path) // 1024} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ads", help="local hosts file for ads/trackers")
    ap.add_argument("--adult", help="local hosts file for adult sites")
    a = ap.parse_args()

    ads = read_hosts(load(a.ads, ADS_URL)) | read_extra("extra_ads.txt")
    adult = read_hosts(load(a.adult, ADULT_URL)) | read_extra("extra_adult.txt")
    ads -= adult  # adult domains are handled (with a block page) by the adult ruleset

    ads_list, adult_list = collapse(ads), collapse(adult)
    print(f"ads/trackers domains: {len(ads_list)}  adult domains: {len(adult_list)}")
    os.makedirs(RULES, exist_ok=True)
    write("ads.json", ads_rules(ads_list))
    write("adult.json", adult_rules(adult_list))
    write("safesearch.json", safesearch_rules())


if __name__ == "__main__":
    main()
