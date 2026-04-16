#!/bin/bash

# STRICT MODE: 
# -e: Exit immediately if a command fails
# -u: Treat unset variables as an error
# -o pipefail: If any command in a pipeline fails, the whole pipeline fails
set -euo pipefail
echo "==> [INIT] Booting Deployly Build Worker..."

# 1. Environment Variable Validation
if [ -z "${GIT_REPO_URL:-}" ] ||[ -z "${PROJECT_ID:-}" ] || [ -z "${DEPLOYMENT_ID:-}" ]; then
  echo "==>[FATAL] Missing required environment variables." >&2
  echo "Expected: GIT_REPO_URL, PROJECT_ID, DEPLOYMENT_ID" >&2
  exit 1
fi

# 2. Workspace Setup
WORKSPACE="/home/deployly_worker/app/workspace"
mkdir -p "$WORKSPACE"

echo "==> [GIT] Cloning repository: $GIT_REPO_URL"

# 3. Secure Clone with Timeouts
# --depth=1 and --single-branch download ONLY the latest commit, saving massive bandwidth/time.
# 'timeout 120s' kills the process if cloning takes longer than 2 minutes (prevents hung tasks).
if ! timeout 120s git clone --depth=1 --single-branch "$GIT_REPO_URL" "$WORKSPACE"; then
    echo "==> [FATAL] Git clone timed out or failed." >&2
    exit 1
fi

echo "==> [GIT] Repository cloned successfully."

# 4. Handoff to Node.js
# We use 'exec' to replace the bash process with the Node.js process to pass signals properly.
cd "$WORKSPACE"
exec node /home/deployly_worker/app/dist/script.js