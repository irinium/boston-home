#!/bin/sh
# Deletes the QA account (and with it all its data) from the TEST project. Refuses any other project.
set -eu
case "$SUPABASE_URL" in https://gfqlkrcgqvufgoknnxlm.supabase.co) ;; *) echo "QA runs only against the test project"; exit 1;; esac
case "$QA_EMAIL" in *@resend.dev|qa*@boston-home.com) ;; *) echo "QA_EMAIL must be a QA address"; exit 1;; esac
auth() { curl -fsS -H "apikey: $SUPABASE_SECRET_KEY" -H "Authorization: Bearer $SUPABASE_SECRET_KEY" "$@"; }
ids=$(auth "$SUPABASE_URL/auth/v1/admin/users?per_page=1000" | python3 -c 'import json,os,sys; print(" ".join(u["id"] for u in json.load(sys.stdin)["users"] if (u.get("email") or "").lower() == os.environ["QA_EMAIL"].lower()))')
for id in $ids; do auth -X DELETE "$SUPABASE_URL/auth/v1/admin/users/$id" > /dev/null && echo "deleted QA account $id"; done
[ -n "$ids" ] || echo "no QA account"
