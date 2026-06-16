import os
import time
import json
import requests
import feedparser
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "cache_release_notes.json"
CACHE_EXPIRY_SECONDS = 300  # 5 minutes

def parse_summary(summary_html):
    """
    Parses the BigQuery release notes XML summary HTML,
    splitting it by <h3> headers to isolate individual change items.
    """
    soup = BeautifulSoup(summary_html, "html.parser")
    items = []
    current_type = None
    current_elements = []
    
    # contents can contain navstrings and tags. We iterate elements.
    for child in soup.contents:
        if child.name == "h3":
            if current_type is not None:
                content_html = "".join(str(el) for el in current_elements).strip()
                content_text = "".join(el.get_text() for el in current_elements).strip()
                items.append({
                    "type": current_type,
                    "content_html": content_html,
                    "content_text": content_text
                })
            current_type = child.get_text().strip()
            current_elements = []
        elif child.name is not None:
            current_elements.append(child)
            
    if current_type is not None:
        content_html = "".join(str(el) for el in current_elements).strip()
        content_text = "".join(el.get_text() for el in current_elements).strip()
        items.append({
            "type": current_type,
            "content_html": content_html,
            "content_text": content_text
        })
        
    return items

def fetch_and_parse_feed():
    """
    Fetches the Atom feed from Google Cloud, parses it with feedparser,
    and structures it into entries and separate change items.
    """
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        feed_data = feedparser.parse(response.content)
        
        entries = []
        for entry in feed_data.entries:
            parsed_items = parse_summary(entry.summary)
            entries.append({
                "id": entry.get("id", ""),
                "title": entry.get("title", ""),
                "link": entry.get("link", ""),
                "updated": entry.get("updated", ""),
                "items": parsed_items
            })
            
        data = {
            "last_fetched": time.time(),
            "feed_title": feed_data.feed.get("title", "BigQuery - Release notes"),
            "entries": entries
        }
        
        # Save cache file
        try:
            with open(CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            app.logger.error(f"Error saving cache: {e}")
            
        return data, None
    except Exception as e:
        return None, str(e)

def get_release_notes(force=False):
    """
    Retrieves release notes from cache if available and not expired,
    otherwise fetches live from Google Cloud.
    """
    if not force and os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            
            # Check if cache is still valid
            if time.time() - data.get("last_fetched", 0) < CACHE_EXPIRY_SECONDS:
                return data, None
        except Exception as e:
            app.logger.warning(f"Error reading cache: {e}")
            
    # Fetch live
    return fetch_and_parse_feed()

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/release-notes")
def api_release_notes():
    force = request.args.get("force", "false").lower() == "true"
    data, error = get_release_notes(force=force)
    
    if error:
        # If live fetch fails, try to return expired cache as fallback
        if os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                return jsonify({
                    "success": True,
                    "data": data,
                    "warning": f"Failed to fetch fresh data: {error}. Serving cached data."
                })
            except Exception:
                pass
        return jsonify({"success": False, "error": error}), 500
        
    return jsonify({"success": True, "data": data})

if __name__ == "__main__":
    # Standard Flask port is 5000. Running in debug mode.
    app.run(debug=True, port=5000)
