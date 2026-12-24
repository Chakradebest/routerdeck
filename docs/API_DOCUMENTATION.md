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
| PUT `/fleet/:id` | `{ revision, ip, notes }` |
| POST `/fleet/:id/inspect` | Identify without a login |
| POST `/fleet/:id/backup?name&firmware&note` | Store a file, 4 MB at most |
| GET, DELETE `/backups/:id` | Download or delete a stored file |
| POST `/notices/read` | Mark notifications read |
| POST `/shutdown` | Stop the app |

Fleet ids: `r8000`, `ea6900`, `e2500`, `e900`, `pixlink`.

No call changes a router.
