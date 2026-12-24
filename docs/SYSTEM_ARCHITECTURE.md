# System architecture

```mermaid
flowchart TB
  UI[Dashboard<br>React] -->|loopback HTTP, session token| API[API server<br>Node.js]
  API --> ENG[Engine<br>schedules, analysis, findings]
  ENG --> DB[(SQLite)]
  ENG --> PC[PC collectors<br>Wi-Fi, ping, DNS, traffic]
  ENG --> ID[Identify without login<br>Netgear, Linksys]
  ENG -. planned .-> AD[Router adapters]
  AD -.-> OW[OpenWrt<br>ubus over HTTPS]
  AD -.-> FT[FreshTomato<br>SSH]
  AD -.-> ST[Stock firmware<br>read-only]
  ID --> G{Safety guard}
  AD -.-> G
  G -->|allowed| LAB[Lab routers]
  G -->|refused| MAIN[Main router]
```

Solid lines are built. Dotted lines are planned.

## Parts

| Path | Job |
|---|---|
| `server/safety.ts` | Decides which addresses may be contacted. Fails closed |
| `server/collect.ts` | Reads Windows network state, ping, DNS, SSDP |
| `server/inspect.ts` | Identifies a router from pages that need no login |
| `server/analysis/` | Pure functions: parsing, channel load, stability, security |
| `server/compat.ts` | Firmware verdict per model and revision, with sources |
| `server/engine.ts` | Schedules and current state |
| `server/store.ts` | SQLite storage |
| `server/http.ts` | API, session and static files |
| `web/src/` | Dashboard |

## Technology choices

| Choice | Reason |
|---|---|
| Runs on the PC, not on a router | The oldest routers have 32 MB RAM, and the main router must not be touched |
| Node.js 24, no runtime packages | Runs TypeScript directly and includes SQLite, so there is no server dependency to patch |
| React and Vite | Build-time only. Everything ships as static files |
| SQLite | One file, no service. Node still labels its module experimental |
| Polling every 5 seconds | Simpler than WebSockets and enough for this data |
| No agent on routers | OpenWrt already has ubus, and small devices have no room |

## Planned adapter contract

Each adapter reports its capabilities first, and the dashboard draws only what is reported. A missing capability is shown as unavailable with the reason.

Every change follows the same steps:

1. Read the current value and store a backup.
2. Show the exact difference and ask for confirmation.
3. Apply with a rollback timer. On OpenWrt this is `uci apply` with rollback.
4. Check that the router still answers.
5. Confirm, or let the timer undo it.

Firmware without a rollback timer gets read-only support until an equivalent exists and is tested.
