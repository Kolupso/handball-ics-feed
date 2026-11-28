"""Runs the scraper now, and then again every SCRAPE_EVERY_HOURS hours, forever.

This is the container's main program. It only uses Python's standard library,
so there is nothing extra to install. Docker restarts it if it ever crashes.
"""

import os
import signal
import subprocess
import sys
import threading
from datetime import datetime, timedelta, timezone

# The command that runs one scrape. Change it here if your scraper starts differently.
SCRAPER_COMMAND = [sys.executable, "-u", "handball_main_proton.py"]

# How often to scrape, in hours. compose.yaml can set it; once a day if nothing is set.
EVERY_HOURS = float(os.environ.get("SCRAPE_EVERY_HOURS", "24"))

# A scrape that takes longer than this is stopped, so a stuck website can't block the next runs.
TIMEOUT_MINUTES = float(os.environ.get("SCRAPE_TIMEOUT_MINUTES", "15"))

# Set when Docker asks the container to stop ("docker compose down"), so we stop waiting at once.
stop = threading.Event()


def log(message: str) -> None:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    print(f"[{now}] {message}", flush=True)


def run_once() -> None:
    log("scrape started")
    try:
        result = subprocess.run(SCRAPER_COMMAND, timeout=TIMEOUT_MINUTES * 60)
    except subprocess.TimeoutExpired:
        log(f"scrape FAILED: took longer than {TIMEOUT_MINUTES:g} minutes and was stopped")
        return
    if result.returncode == 0:
        log("scrape finished OK")
    else:
        # The scraper printed its own error above this line. We keep going and try again next time.
        log(f"scrape FAILED with exit code {result.returncode}")


def main() -> None:
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    log(f"scheduler started: scraping now and then every {EVERY_HOURS:g} hours")

    while not stop.is_set():
        run_once()
        next_run = datetime.now(timezone.utc) + timedelta(hours=EVERY_HOURS)
        log(f"next scrape at {next_run.strftime('%Y-%m-%d %H:%M UTC')}")
        stop.wait(EVERY_HOURS * 3600)  # sleeps, but wakes up at once if Docker says stop

    log("scheduler stopped")


if __name__ == "__main__":
    main()
