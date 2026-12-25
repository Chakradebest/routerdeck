# API

Base address `http://127.0.0.1:47800/api`. For the dashboard's own use. All calls need the session cookie. Everything except GET also needs the header `x-routerdeck: 1`. Errors return `{ "error": "message" }`.

| Method and path | Purpose |
|---|---|
| GET `/state` | Current state of everything |
| GET `/history?hours=1..720` | Delay and traffic samples, at most about 600 points each |
| GET `/report?redact=1` | Markdown report |
| POST `/scan/wifi`, `/scan/network` | Scan now |
| POST `/check/dns` | Test DNS now |
| POST `/check/openwrt` | Look up the current OpenWrt release |
| POST `/diagnose` | `{ kind: "ping" \| "dns" \| "trace", host }` |
| PUT `/devices/:mac` | `{ label }` |
| POST `/devices/:mac/protect` | Never inspect this device |
| PUT `/fleet/:id` | `{ revision, ip, notes, spare }` |
| POST `/fleet/:id/inspect` | Identify without a login |
| POST `/fleet/:id/connect` | `{ password, allowHttp }`. OpenWrt only |
| POST `/fleet/:id/disconnect`, `/forget` | End the session, or also forget the pairing |
| POST `/fleet/:id/plan` | `{ kind, params }`. Returns a preview, sends nothing |
| POST `/fleet/:id/password` | `{ password }`. Takes effect at once |
| POST `/fleet/:id/survey` | `{ radio }`. Lists Wi-Fi networks in range |
| GET, PUT `/fleet/:id/allowed`, POST `/reload` | Always-allowed sites, reload the lists |
| POST `/security/scan` | Check devices for open services |
| POST `/firmware/prepare` | Download and verify files |
| POST `/firmware/flash` | `{ kind: "openwrt" \| "stock", confirm: "INSTALL R8000" }`. **Writes firmware** |
| POST `/firmware/finish` | Point the app at the freshly installed router |
| POST `/change/apply` | `{ planId }`. Starts the 90 second timer |
| POST `/change/keep`, `/change/undo` | Decide on the pending change |
| POST `/fleet/:id/backup?name&firmware&note` | Store a file, 4 MB at most |
| GET, DELETE `/backups/:id` | Download or delete a stored file |
| POST `/notices/read` | Mark notifications read |
| POST `/shutdown` | Stop the app |

Fleet ids: `r8000`, `ea6900`, `e2500`, `e900`, `pixlink`, `other`.

Change kinds: `dns-filter`, `filters`, `block-sites`, `shield`, `wifi`, `guest`, `mode`, `vpn`, `close-wan`, `disable-rule`, `upnp-off`. Only `/change/apply`, `/password`, `/allowed` and `/firmware/flash` change a router.
