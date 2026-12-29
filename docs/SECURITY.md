# Security

## Design

| Risk | Protection |
|---|---|
| Other machines reach the app | Listens on 127.0.0.1 only |
| Other local users or web pages reach it | Random 256-bit session token, HttpOnly SameSite=Strict cookie |
| DNS rebinding | Unknown Host headers are refused |
| Cross-site requests | Writes need a custom header |
| Command injection | No shell. Hosts are checked against a strict pattern |
| Accidental contact with the main router | Safety guard, see [NETWORK_ARCHITECTURE.md](NETWORK_ARCHITECTURE.md) |
| Router password | Kept in memory. Stored only if you choose "Stay signed in", encrypted by the system (DPAPI, Keychain or the Linux keyring) |
| Someone imitating a paired router | Certificate and hardware address are pinned at first connection and checked before anything is sent |
| Router without encryption | Refused unless you allow it for a direct cable |
| Wi-Fi and VPN keys | Never sent to the browser. Previews show "hidden" |
| Hostile router replies | Size limits, timeouts, no redirects, shown as text only |

## The window

The interface runs in a sandbox without access to files or programs. It can show only the app itself, and links open in your browser.

## Known limits

- Stored router backups are **not encrypted**. They are in your own user folder. Use BitLocker to protect them if the PC is stolen.
- Programs running as you can read the app's data, like that of any app.
- The first connection to a router trusts the certificate it sees. Make it over a direct cable.
- Automatic installation needs the exact model name from the router itself, over the cable, not older than an hour, and is refused for protected routers. The file must match OpenWrt's published checksum.
- Linksys firmware takes the admin password unencrypted. The app asks for confirmation that the way there is a cable or the router's own protected Wi-Fi, and never contacts a protected router.
- Automatic router backups contain passwords and keys, like any router backup.
- The device check only tries to connect to 11 known services. It is not a virus or vulnerability scan.
- The address shield and malware lists reduce risk but do not replace antivirus software.
- Firmware installation runs one small script with administrator rights, after you type a confirmation and approve the Windows prompt or type your password on Linux. The Linux script copies the files to a folder only the administrator can change and checks them there.
- The app does not detect intrusions. It announces new devices and outages.

## Outgoing connections

- Ping to `1.1.1.1` every 10 seconds.
- DNS lookups through your configured resolver every 10 minutes: `example.com`, four ad hosts and one random name.
- `sysupgrade.openwrt.org`, `downloads.netgear.com` and `github.com`, only when you press **Prepare files**. The build request names the router model and add-ons, nothing about you.
- `downloads.openwrt.org`, only when you press **Check OpenWrt release**.

Nothing about your network is sent anywhere.

## Rules for the router phase

- Management over HTTPS or SSH on the lab network, never from the internet.
- One unique password per router.
- Established components only: nftables, dnsmasq, hostapd, WireGuard.
