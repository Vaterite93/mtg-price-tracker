#!/usr/bin/env python3
"""Tell browsers to run nothing on the site but its own code and Google's login. Runs when the site is published.

    python secure.py site/index.html

This adds a Content-Security-Policy with a fingerprint of the script in the page. If someone managed to get
code into the page in another way, such as through a deck name, the browser would refuse to run it.
A new outside address that the site needs has to be added to POLICY.
"""
import base64
import hashlib
import re
import sys
from pathlib import Path

POLICY = {
    "default-src": "'none'",
    # apis.google.com and the frame are the Google login window. The scripts are Firebase.
    "script-src": "'self' https://www.gstatic.com/firebasejs/ https://apis.google.com",
    "frame-src": "https://{auth}",
    "connect-src": "'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com"
                   " https://securetoken.googleapis.com https://api.scryfall.com",
    "img-src": "'self' data: blob: https://cards.scryfall.io",
    "style-src": "'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src": "https://fonts.gstatic.com",
    "media-src": "'self' blob:",
    "worker-src": "'self'",
    "manifest-src": "'self'",
    "base-uri": "'none'",
    "form-action": "'none'",
}


def secure(page, auth):
    scripts = re.findall(r"<script>(.*?)</script>", page, re.S)
    if not scripts or len(scripts) != len(re.findall(r"<script\b", page)):
        raise SystemExit("Expected only plain <script> elements in the page")
    if "Content-Security-Policy" in page or page.count('<meta charset="utf-8">') != 1:
        raise SystemExit("The page has a policy already, or no <meta charset>")
    prints = "".join(f" 'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in scripts)
    policy = "; ".join(f"{k} {v.format(auth=auth)}{prints if k == 'script-src' else ''}" for k, v in POLICY.items())
    first = '<meta charset="utf-8">'
    return page.replace(first, f'{first}<meta http-equiv="Content-Security-Policy" content="{policy}">')


if __name__ == "__main__":
    path = Path(sys.argv[1])
    auth = re.search(r'authDomain: "([a-z0-9.-]+)"', (path.parent / "login-config.js").read_text(encoding="utf-8"))
    # Browsers read every line ending as \n before they take the fingerprint, so write them that way too.
    page = path.read_text(encoding="utf-8")
    path.write_text(secure(page, auth[1]), encoding="utf-8", newline="\n")
