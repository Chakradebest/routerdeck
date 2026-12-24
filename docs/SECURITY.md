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
| Hostile router replies | 64 KB limit, 4 second timeout, no redirects, shown as text only |

## Known limits

- Stored router backups are **not encrypted**. The installer restricts the data folder to your Windows account. Use BitLocker to protect them if the PC is stolen.
- The session token travels in the launch address and is visible to programs running as you.
- The app does not detect intrusions. It announces new devices and outages.

## Outgoing connections

- Ping to `1.1.1.1` every 10 seconds.
- DNS lookups through your configured resolver every 10 minutes: `example.com`, four ad hosts and one random name.
- `downloads.openwrt.org`, only when you press **Check OpenWrt release**.

Nothing about your network is sent anywhere.

## Rules for the router phase

- Management over HTTPS or SSH on the lab network, never from the internet.
- One unique password per router, kept in Windows Credential Manager and never in the database.
- Established components only: nftables, dnsmasq, hostapd, WireGuard.
