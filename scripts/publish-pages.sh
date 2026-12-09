#!/bin/sh
set -eu

release=$(mktemp -d)
trap 'rm -rf "$release"' EXIT

source="$release/source"
deployment="$release/deployment"
mkdir "$source"
git archive --format=tar --output="$release/source.tar" HEAD
tar -xf "$release/source.tar" -C "$source"
(
  cd "$source"
  npm run check
  npm run build:pages
)

awk '/^<!-- source-only -->$/ { found = 1; exit } { print } END { if (!found) exit 1 }' \
  "$source/README.md" > "$release/README.md"

cat >> "$release/README.md" <<'EOF'

## Source code

[Browse the source, build the atlas, or contribute](https://github.com/anaba5is/panjab-history-atlas).
EOF

github_git() {
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' "$@"
}

github_git clone --depth 1 --branch main https://github.com/anaba5is/panjab-history-viz.git "$deployment"
mkdir -p "$deployment/site" "$deployment/docs/screenshots"
rsync -a --delete "$source/dist/panjab-history-viz/" "$deployment/site/"
rsync -a --delete "$source/docs/screenshots/" "$deployment/docs/screenshots/"
cp "$release/README.md" "$deployment/README.md"
git -C "$deployment" add -- site docs/screenshots README.md

if git -C "$deployment" diff --cached --quiet; then
  printf '%s\n' 'The latest atlas build and README are already in the Pages repository.'
  exit 0
fi

git -C "$deployment" -c user.name="$(git config user.name)" \
  -c user.email="$(git config user.email)" commit -m 'Publish the atlas build'
github_git -C "$deployment" push origin HEAD:main
