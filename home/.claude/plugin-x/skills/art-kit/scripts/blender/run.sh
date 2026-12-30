#!/bin/zsh
# run.sh <script> [args…] [final]: Blender with no window; a draft without `final`; the processor unless `metal`
cd "$(dirname "$0")"
nice -n 19 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P "$1.py" -- "${@:2}" 2>&1 | grep -E "DONE|Error|error|File|line" | head -14
