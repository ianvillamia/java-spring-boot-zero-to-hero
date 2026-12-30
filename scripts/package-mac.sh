#!/bin/sh
# Build "Java Spring Boot Zero to Hero.app" into dist/ for this Mac's architecture.
set -eu
cd "$(dirname "$0")/.."

ARCH="$(node -p process.arch)"
# No colon in the bundle name: macOS does not allow one in file names.
NAME="Java Spring Boot Zero to Hero"
APP="dist/$NAME-darwin-$ARCH/$NAME.app"

# Quiz questions and code snippets are built from quiz/*/source; make sure the JSON is current.
node scripts/build-questions.js
node scripts/build-snippets.js

sh scripts/make-icns.sh

# Only the code goes into the app. It reads learning/, drills/, identification/, part-quizzes/, quiz/ and
# results/ from this project folder (~/Desktop/projects/jclaude), so editing a lesson or a quiz needs no rebuild.
npx electron-packager . "$NAME" \
  --platform=darwin \
  --icon=build/icon.icns \
  --arch="$ARCH" \
  --out=dist \
  --overwrite \
  --app-bundle-id=local.jclaude \
  --ignore='^/dist' \
  --ignore='^/build' \
  --ignore='^/scripts' \
  --ignore='(^|/)\.env' \
  --ignore='^/results' \
  --ignore='^/learning' \
  --ignore='^/drills' \
  --ignore='^/quiz' \
  --ignore='^/identification' \
  --ignore='^/part-quizzes' \
  --ignore='^/test' \
  --ignore='^/docs' \
  --ignore='^/\.git' \
  --ignore='^/\.env' \
  --ignore='^/\.claude'

# Ignore ELECTRON_RUN_AS_NODE (VS Code sets it, and `open` passes it on),
# which would otherwise start the app as plain Node and exit silently.
npx electron-fuses write --app "$APP" RunAsNode=off

# Packager renames the Electron binary, which breaks Electron's signature.
# Apple Silicon refuses to run unsigned code, so re-sign ad hoc.
codesign --force --deep --sign - "$APP"
codesign --verify --deep "$APP"

echo "Built: $(pwd)/$APP"
