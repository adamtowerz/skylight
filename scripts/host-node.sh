#!/usr/bin/env bash
# Runs a browser script for Lucet's host scripts (`lucet.toml`). Chrome can't start inside a
# worktree's sandbox (it writes to the per-user /var/folders directories, whatever $HOME and
# $TMPDIR say), so the scripts that drive it run on the Mac, where the environment Lucet passes
# on may not have nvm's node on its PATH.
command -v node >/dev/null 2>&1 || . "$HOME/.nvm/nvm.sh"
exec node "$@"
