#!/bin/bash
# Runs the real installation script and the real nmrpflash against a pretend R8000 on a virtual cable.
# Needs Linux and administrator rights: test/flash-linux.sh TOOL
[ "$(id -u)" = 0 ] || exec sudo bash "$0" "$@"
here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); chmod 755 "$work"; failed=0; cp "$1" "$work/tool"; chmod 755 "$work/tool"
command -v sudo >/dev/null || exit 1
ip netns add router; ip link add rdtest type veth peer name rdport; ip link set rdport netns router; ip link set rdtest up
mac=02:11:22:33:44:55; ip netns exec router ip link set rdport address $mac up
trap 'ip netns del router 2>/dev/null; ip link del rdtest 2>/dev/null; rm -rf "$work"' EXIT
head -c 3000001 /dev/urandom > "$work/image"; sum() { sha256sum "$1" | cut -d' ' -f1; }
flash() { rm -f "$work/result"; yes '' | timeout "${LIMIT:-150}" bash "$here/../server/platform/flash.sh" "$work/tool" "$(sum "$work/tool")" "$work/image" "${1:-$(sum "$work/image")}" "${2:-$mac}" "${3:-rdtest}" "$work/result" > "$work/log" 2>&1; cat "$work/result" 2>/dev/null; }
router() { ip netns exec router python3 "$here/fake-r8000.py" rdport $mac "$work/got" "$1" > "$work/router" 2>&1 & }
check() { if [ "$2" = yes ]; then echo "ok  $1"; else echo "FAILED $1"; cat "$work/log" "$work/router"; failed=1; fi; }
fresh() { rm -f "$work/got"; pkill -f fake-r8000.py; ip netns exec router ip addr flush dev rdport; sleep 0.5; }

fresh; router; r=$(flash); check "the whole file arrives unchanged, and success is reported" "$([ "$r" = 0 ] && cmp -s "$work/image" "$work/got" && echo yes)"
grep -hE 'configured|received|closed' "$work/router" | sed 's/^/    /'
fresh; router; r=$(flash "$(printf 0%.0s $(seq 64))"); check "a file that differs from its checksum is never sent" "$([ "$r" = changed ] && [ ! -e "$work/got" ] && echo yes)"
fresh; router; r=$(flash "" "" nothere0); check "a missing port is reported, and nothing is sent" "$([ "$r" = adapter ] && [ ! -e "$work/got" ] && echo yes)"
fresh; router; r=$(flash "" 02:99:99:99:99:99); check "another router on the cable gets nothing" "$([ "$r" != 0 ] && [ ! -e "$work/got" ] && echo yes)"
fresh; router cut; r=$(flash); check "a router that stops halfway is reported as not finished" "$([ -n "$r" ] && [ "$r" != 0 ] && echo yes)"
if [ -f "$(dirname "$1")/openwrt-r8000.chk" ] && command -v node >/dev/null; then
  bundle=$(cd "$(dirname "$1")" && pwd); cp -r "$bundle" "$work/bundle"; fresh; router
  timeout 200 node "$here/flash-linux.mts" "$work/bundle" rdtest $mac "$work" > "$work/log" 2>&1; r=$?
  check "the app installs the real OpenWrt image" "$([ $r = 0 ] && cmp -s "$bundle/openwrt-r8000.chk" "$work/got" && echo yes)"; sed 's/^/    /' "$work/log"
fi
check "nothing is left behind" "$([ -z "$(ls -d /run/routerdeck.* 2>/dev/null)" ] && echo yes)"
exit $failed
