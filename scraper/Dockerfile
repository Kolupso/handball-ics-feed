# The scraper's image: Python plus three packages, nothing else.
FROM python:3.12-slim

# Don't write .pyc files, and print log lines immediately instead of holding them back.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Packages first: Docker caches this step, so it only reruns when requirements.txt changes.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Then the code
COPY handball_main_proton.py run_every.py ./

# Run as an ordinary user, not root, just like the API.
RUN useradd --create-home scraper
USER scraper

# run_every.py scrapes once at start, then every SCRAPE_EVERY_HOURS hours.
# Settings (SUPABASE_URL, SUPABASE_SERVICE_KEY) come from compose.yaml, never from a file in the image.
CMD ["python", "run_every.py"]
