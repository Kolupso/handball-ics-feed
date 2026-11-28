import os
import re
import sys
from datetime import datetime, timedelta, timezone

import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv

# Secrets live outside the repo so they can never be committed.
# Run by hand: from ~/.handball_proton.env (same two values as scraper/.env.example).
# In Docker: compose.yaml passes them in from scraper/.env, and this file is simply not there.
load_dotenv(os.path.expanduser("~/.handball_proton.env"))

SUPABASE_TABLE = "handball_events"
MATCH_DURATION = timedelta(hours=2)
NOT_A_CHANNEL = {"Se alle TV kanaler"}


def parse_matchholder(block, gender):
    match_div = block.find("div", class_="match")
    if not match_div:
        return None

    # --- Stable id: the site's own game id, unchanged if the time or teams change ---
    game_el = block.find(attrs={"data-gameid": True})
    if not game_el:
        return None
    game_id = game_el["data-gameid"]

    # --- Start time as an aware UTC datetime (stored as timestamptz in Supabase) ---
    start = datetime.fromtimestamp(int(match_div["data-gamestart"]), tz=timezone.utc)

    # --- Teams ---
    team1_el = match_div.find("div", class_="TEAM1")
    team2_el = match_div.find("div", class_="TEAM2")

    home = team1_el.find("span").get_text(strip=True) if team1_el else None
    away = team2_el.find("span").get_text(strip=True) if team2_el else None

    # --- Tournament name ---
    tourn_el = match_div.find("div", class_="tureringsnavn")
    tournament = tourn_el.get_text(strip=True) if tourn_el else None

    # --- TV channels (optional) ---
    tv_imgs = match_div.select(".event_right2 img")
    tv_channels = [img["alt"] for img in tv_imgs if img.get("alt") not in NOT_A_CHANNEL]

    # --- Youth teams: the site's title ends in e.g. "(U21)" -> "(H)" becomes "(H-U21)" ---
    youth = re.search(r"\((U\d+)\)\s*$", match_div.get("title", ""))
    if youth:
        gender = f"{gender[:-1]}-{youth.group(1)})"

    # --- Link to the match page ---
    link_el = block.find("a", href=lambda h: h and "/event/" in h)

    return {
        "id": game_id,
        "title": f"{home} - {away} {gender}",
        "starts_at": start.isoformat(),
        "ends_at": (start + MATCH_DURATION).isoformat(),
        "location": ", ".join(tv_channels),
        "description": tournament or "",
        "url": link_el["href"] if link_el else None,
    }


def scrape(url, gender):
    resp = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
    resp.raise_for_status()

    # Pass bytes so BeautifulSoup reads the charset from the page;
    # the server's Content-Type header has a typo ("urf-8").
    soup = BeautifulSoup(resp.content, "html.parser")

    # The first matchholder is the site-wide "today" list, not the national team
    matchholders = soup.find_all("div", class_="matchholder")[1:]

    events = []
    for block in matchholders:
        # One odd match on the page (say, no start time yet) must not stop all the others
        # from updating. Skip it, but say so in the log.
        try:
            event = parse_matchholder(block, gender)
        except (AttributeError, KeyError, ValueError) as err:
            print(f"WARNING: skipped a match on {url} that could not be read: {err!r}")
            continue
        if event:
            events.append(event)
    return events


def upsert_events(events):
    base_url = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_KEY"]

    headers = {
        "apikey": key,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    # Legacy keys are JWTs and also go in Authorization; new sb_secret_ keys must not
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"

    seen_at = datetime.now(timezone.utc).isoformat()
    rows = [{**e, "last_seen_at": seen_at} for e in events]

    resp = requests.post(
        f"{base_url}/rest/v1/{SUPABASE_TABLE}?on_conflict=id",
        headers=headers,
        json=rows,
        timeout=30,
    )
    if not resp.ok:
        sys.exit(f"Supabase upsert failed ({resp.status_code}): {resp.text}")


# web scraper
urls = {
    "https://sofabold.dk/kalender/herrelandsholdet-haandbold/all": "(H)",
    "https://sofabold.dk/kalender/kvindelandsholdet-haandbold/all": "(K)",
}

results = []
for url, gender in urls.items():
    results.extend(scrape(url, gender))

if "--dry-run" in sys.argv:
    for r in results:
        print(r)
    sys.exit(0)

# Some days there are simply no matches listed. That's fine: nothing to write, and not an error.
if not results:
    print(f"{datetime.now():%Y-%m-%d %H:%M} no matches on the website right now; nothing to upsert")
    sys.exit(0)

upsert_events(results)
print(f"{datetime.now():%Y-%m-%d %H:%M} upserted {len(results)} events")
