#!/bin/sh
# Builds the iOS app from this working tree, as it is, and uploads it to TestFlight.
# Uses the "testflight" profile in eas.json, which points at the test Supabase project.
# Run it in an ordinary terminal: EAS asks for the Apple ID, its 2FA code and credentials.
set -e
cd "$(dirname "$0")/.."
EAS_NO_VCS=1 npx eas-cli@latest build --platform ios --profile testflight --auto-submit
