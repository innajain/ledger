#!/usr/bin/env bash
# Build a commit into a self-contained release folder, ready to hand to whoever runs the server.
#
#   scripts/release.sh [git-ref]   build <git-ref> (default HEAD) into ~/ledger-releases/<sha>
#
# The release holds the app, its migrations with the tool that applies them, two commands
# (bin/migrate and bin/start) and a README for the people running it. They need Node and
# Postgres, and nothing from this repository. It runs on the kind of machine it was built on.
#
# It is built from the commit alone, in a clean folder, so uncommitted work and .env files
# never end up in it.
#
# Env: RELEASES_DIR (default ~/ledger-releases).
set -euo pipefail

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
die() {
  printf '\033[31merror:\033[0m %s\n' "$*" >&2
  exit 1
}

cd "$(git rev-parse --show-toplevel)"
SHA=$(git rev-parse --verify "${1:-HEAD}^{commit}")
SHORT=${SHA:0:7}
RELEASES_DIR=${RELEASES_DIR:-$HOME/ledger-releases}
OUT="$RELEASES_DIR/$SHORT"
[ ! -e "$OUT" ] || die "$OUT already exists"

mkdir -p "$RELEASES_DIR"
WORK=$(mktemp -d "$RELEASES_DIR/.building-XXXXXX")
trap 'rm -rf "$WORK"' EXIT
SRC="$WORK/src"
REL="$WORK/release"
mkdir "$SRC" "$REL" "$REL/bin" "$REL/migrate"
git archive "$SHA" | tar -x -C "$SRC"

NODE_VERSION=$(cat "$SRC/.nvmrc")
[ "$(node --version)" = "v$NODE_VERSION" ] || die "this is Node $(node --version), but $SHORT needs v$NODE_VERSION (.nvmrc)"

say "Building $SHORT"
export NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1
(
  cd "$SRC"
  pnpm install --frozen-lockfile
  NEXT_OUTPUT_STANDALONE=1 pnpm build
)
# Next leaves the browser's files out of the standalone folder.
cp -R "$SRC/.next/standalone" "$REL/app"
cp -R "$SRC/.next/static" "$REL/app/.next/static"
cp -R "$SRC/public" "$REL/app/public"

say "Packing the migrations"
cp -R "$SRC/prisma" "$SRC/prisma.config.ts" "$SRC/pnpm-lock.yaml" "$SRC/pnpm-workspace.yaml" "$REL/migrate/"
(
  cd "$REL/migrate"
  # Only what prisma.config.ts and `prisma migrate deploy` need, at the versions in the lockfile.
  node -e '
    const { devDependencies: d, packageManager } = require(process.argv[1])
    const pkg = { private: true, type: "module", packageManager, devDependencies: { dotenv: d.dotenv, prisma: d.prisma } }
    require("fs").writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n")
  ' "$SRC/package.json"
  pnpm install --no-frozen-lockfile
  # pnpm trims the lockfile to these two; anything in it that ours lacks was never tested.
  added=$(grep -E '^  [^ (]+@[0-9][^(]*:$' pnpm-lock.yaml | grep -vxFf "$SRC/pnpm-lock.yaml" || true)
  [ -z "$added" ] || die "these versions are not in Ledger's lockfile: $added"
  rm pnpm-lock.yaml pnpm-workspace.yaml
)

echo "$SHA" >"$REL/REVISION"
cp "$SRC/example.env" "$REL/example.env"

cat >"$REL/bin/migrate" <<'END'
#!/bin/sh
# Bring the database up to date with this release. It applies only what is missing, so it is
# safe to run again.
set -eu
: "${DATABASE_URL:?is not set (see README.md)}"
cd "$(dirname "$(readlink -f "$0")")/../migrate"
export CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
exec "${NODE:-node}" node_modules/prisma/build/index.js migrate deploy
END

cat >"$REL/bin/start" <<'END'
#!/bin/sh
# Run Ledger in the foreground. It stops at once if a required setting is missing.
set -eu
cd "$(dirname "$(readlink -f "$0")")/../app"
GIT_COMMIT_SHA=$(cat ../REVISION)
export GIT_COMMIT_SHA NODE_ENV=production PORT="${PORT:-3000}" HOSTNAME="${HOST:-127.0.0.1}"
exec "${NODE:-node}" server.js
END
chmod 755 "$REL/bin/migrate" "$REL/bin/start"

cat >"$REL/README.md" <<END
# Ledger $SHORT

Needs Node $NODE_VERSION, and PostgreSQL 17 with an empty database owned by its own role.

1. Set in the environment:
   - \`DATABASE_URL\`, such as \`postgresql://ledger@localhost/ledger?host=/run/postgresql\`
   - \`JWT_SECRET\`, from \`openssl rand -hex 32\`. Keep it the same between releases.
   - \`BLOB_FS_DIR\`, the full path of a writable folder for attachments
   - Optional: \`HOST\` (127.0.0.1), \`PORT\` (3000), \`NODE\` (path to node). The rest are in \`example.env\`.
2. Run \`bin/migrate\` before starting each new release.
3. Run \`bin/start\`. It is up when \`/api/health/ready\` answers 200.

Serve it over HTTPS. Back up the database and the attachments folder.
END

mv "$REL" "$OUT"
say "Release ready: $OUT ($(du -sh "$OUT" | cut -f1))"
