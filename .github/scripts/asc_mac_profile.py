#!/usr/bin/env python3
"""Fetch (or make) the Mac App Store provisioning profile for HarmonieMD.

Uses the App Store Connect API key the studio keeps as organization secrets.
Prints only names and ids, never key material.

usage: asc_mac_profile.py KEY_PATH KEY_ID ISSUER_ID BUNDLE_ID CERT_SERIAL OUT_PATH
"""
import base64
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt  # PyJWT, installed by the workflow

API = "https://api.appstoreconnect.apple.com/v1"
PROFILE_NAME = "HarmonieMD Mac App Store CI"

key_path, key_id, issuer, bundle, serial, out_path = sys.argv[1:7]
with open(key_path) as f:
    private_key = f.read()


def token():
    now = int(time.time())
    return jwt.encode({"iss": issuer, "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
                      private_key, algorithm="ES256", headers={"kid": key_id, "typ": "JWT"})


def call(method, path, body=None):
    url = path if path.startswith("http") else API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        sys.exit(f"::error::App Store Connect API {method} {path.split('?')[0]} -> {e.code}: {detail[:800]}")


def norm(s):
    return s.upper().lstrip("0")


# ---- bundle id -----------------------------------------------------------------
q = urllib.parse.urlencode({"filter[identifier]": bundle, "limit": 50})
found = [b for b in call("GET", f"/bundleIds?{q}")["data"] if b["attributes"]["identifier"] == bundle]
if found:
    bundle_res = found[0]
    print(f"Bundle id {bundle}: found ({bundle_res['attributes'].get('platform')})")
else:
    bundle_res = call("POST", "/bundleIds", {"data": {"type": "bundleIds", "attributes": {
        "identifier": bundle, "name": "HarmonieMD", "platform": "UNIVERSAL"}}})["data"]
    print(f"Bundle id {bundle}: created")

# ---- the distribution certificate we imported -------------------------------------
certs = call("GET", "/certificates?limit=200")["data"]
cert = next((c for c in certs if norm(c["attributes"].get("serialNumber", "")) == norm(serial)), None)
if not cert:
    sys.exit("::error::The imported Apple Distribution certificate is not on this App Store Connect team.")
print(f"Certificate: {cert['attributes'].get('certificateType')} {cert['attributes'].get('name')}")

# ---- reuse our profile if it is still good, else make a fresh one -----------------
q = urllib.parse.urlencode({"filter[name]": PROFILE_NAME, "include": "bundleId,certificates", "limit": 50})
for p in call("GET", f"/profiles?{q}")["data"]:
    rel = p.get("relationships", {})
    ok = (p["attributes"].get("profileState") == "ACTIVE"
          and p["attributes"].get("profileType") == "MAC_APP_STORE"
          and rel.get("bundleId", {}).get("data", {}).get("id") == bundle_res["id"]
          and any(c["id"] == cert["id"] for c in rel.get("certificates", {}).get("data", [])))
    if ok:
        profile = p
        print("Profile: reusing", PROFILE_NAME)
        break
    call("DELETE", f"/profiles/{p['id']}")
    print("Profile: removed a stale copy")
else:
    profile = call("POST", "/profiles", {"data": {
        "type": "profiles",
        "attributes": {"name": PROFILE_NAME, "profileType": "MAC_APP_STORE"},
        "relationships": {
            "bundleId": {"data": {"type": "bundleIds", "id": bundle_res["id"]}},
            "certificates": {"data": [{"type": "certificates", "id": cert["id"]}]}}}})["data"]
    print("Profile: created", PROFILE_NAME)

with open(out_path, "wb") as f:
    f.write(base64.b64decode(profile["attributes"]["profileContent"]))
print("Profile written")
