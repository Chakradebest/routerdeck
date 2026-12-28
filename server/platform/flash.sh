#!/bin/bash
# Opened by RouterDeck in a terminal, after the owner typed the confirmation.
# Sends one checked firmware file to one hardware address, through Netgear's own recovery protocol.
# Only the marked steps run with administrator rights. The rest runs as the user.
tool=$1 tool_sha=$2 image=$3 image_sha=$4 mac=$5 port=$6 result=$7
say() { printf '\n  %s\n' "$1"; }
finish() { printf '%s' "$1" > "$result.part" && mv "$result.part" "$result"; say "$2"; read -r -p "  Press Enter to close. "; exit; }
trap 'printf stopped > "$result"' HUP INT TERM
printf '\033]0;RouterDeck: installing firmware\007'
[[ $mac =~ ^([0-9a-f]{2}:){5}[0-9a-f]{2}$ && $port =~ ^[A-Za-z0-9._-]+$ && -d /sys/class/net/$port ]] || finish adapter "The network port was not found."
say "This computer's password is needed to send firmware over the cable."; echo
for try in 1 2 3 4 5; do sudo -v -p "  Password: " && break; [ $try = 5 ] && finish denied "Permission was not given. Nothing was sent to the router."; done
say "1. The router must be OFF now."
echo '  2. When you see "Waiting for Ethernet connection", switch it ON.'
echo "  3. Do not touch the power or the cable until this window says it is finished."; echo
read -r -p "  Is the router off? Press Enter to begin. "; echo

# With administrator rights. The files are copied to a folder only the administrator can change, and
# checked there, so they cannot be exchanged after the check. The port is given back at the end.
sudo /bin/bash -c '
  set -e; umask 077; safe=$(mktemp -d /run/routerdeck.XXXXXX)
  managed=$(nmcli -g GENERAL.NM-MANAGED device show "$6" 2>/dev/null || true)
  back() { rm -rf "$safe"; if [ "$managed" = yes ]; then nmcli device set "$6" managed yes || true; fi; }
  trap "back \"\$@\"" EXIT; trap "exit 98" HUP INT TERM
  cp -- "$1" "$safe/tool"; cp -- "$3" "$safe/image.chk"
  echo "$2  $safe/tool" | sha256sum -c --status && echo "$4  $safe/image.chk" | sha256sum -c --status || exit 97
  if [ "$managed" = yes ]; then nmcli device set "$6" managed no; fi
  ip link set "$6" up; chmod 700 "$safe/tool"
  code=0; "$safe/tool" -i "$6" -m "$5" -f "$safe/image.chk" || code=$?
  exit $code' flash "$tool" "$tool_sha" "$image" "$image_sha" "$mac" "$port"
code=$?
case $code in
  0) finish 0 "Finished. Wait 5 minutes. If the router has not restarted by then, switch it off and on once." ;;
  97) finish changed "A file changed at the last moment. Nothing was sent." ;;
  *) finish "$code" "It did not finish. Switch the router off, and try again from RouterDeck." ;;
esac
