# -*- coding: utf-8 -*-
"""
Sends one .sql file to the project's database. Nothing else.

Exists so a rollback is a single command under stress, instead of a one-off
script written while the site is down:

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/apply_sql.py <file.sql>
"""
import json
import os
import sys
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")
if len(sys.argv) < 2:
    sys.exit("usage: apply_sql.py <file.sql>")

with open(sys.argv[1], encoding="utf-8") as handle:
    query = handle.read()

req = urllib.request.Request(
    f"https://api.supabase.com/v1/projects/{REF}/database/query",
    data=json.dumps({"query": query}).encode("utf-8"),
    headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=180) as res:
        print(f"applied {sys.argv[1]} ({len(query)} bytes)")
        print((res.read().decode("utf-8") or "")[:400])
except urllib.error.HTTPError as err:
    sys.exit(f"failed ({err.code}): {err.read().decode('utf-8', 'replace')[:800]}")
