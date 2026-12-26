#!/bin/bash
# The real board, private, on this checkout's page and broker: what made-up data can't show, before a land.
# real-board.sh start [ask] [lead] [old]   a private local copy of the board on http://localhost:8799; prints its folder. ask: a permission waits too;
#                                          lead: one that a lead answers; old: the week was read 3 hours ago
# real-board.sh shots <folder> <routes.json> [widths]   routes: {"name":"#hash"}; pictures in <folder>/shots
# real-board.sh stop <folder>    stops what it started and deletes the folder. Always: it is private data, never committed
# It reads ~/Code/bobnet-board-backup/board.json, or the file in BOARD.
set -e; cd "$(dirname "$0")"
case $1 in
start) S=$(mktemp -d /tmp/rb.XXXXXX); node server.mjs $S > $S/server.log 2>&1 &
  sleep 1; S=$(ls -td /tmp/rb.*/ | head -1); S=${S%/}; for i in $(seq 60); do [ -f $S/pid ] && break; sleep 0.5; done
  bash import.sh $S "${BOARD:-$HOME/Code/bobnet-board-backup/board.json}" | grep http=
  node laptop.mjs 0.84 "${@:2}" > $S/laptop.log 2>&1 & echo $! > $S/lpid; sleep 2; echo "$S";;
shots) node shots.mjs $2 $2/shots $3 ${4:-390,1440};;
stop) case $2 in /tmp/rb.*) kill $(cat $2/lpid) $(cat $2/pid); rm -rf "$2"; echo stopped;; esac;;
esac
