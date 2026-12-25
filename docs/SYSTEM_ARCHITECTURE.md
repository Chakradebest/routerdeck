# System architecture

```mermaid
flowchart TB
  UI[Dashboard<br>React] -->|loopback HTTP, session token| API[API server<br>Node.js]
  API --> ENG[Engine<br>schedules, analysis, findings]
  ENG --> DB[(SQLite)]
  ENG --> PC[PC collectors<br>Wi-Fi, ping, DNS, traffic]
  ENG --> ID[Identify without login<br>Netgear, Linksys]
  ENG --> AD[Managed routers<br>plan, apply, keep]
  AD --> OW[OpenWrt<br>ubus over pinned HTTPS]
  AD -. planned .-> FT[FreshTomato<br>SSH]
  ID --> G{Safety guard}
  OW --> G
  G -->|allowed| LAB[Spare routers]
  G -->|refused| MAIN[Main router]
```

Solid lines are built. Dotted lines are planned.

## Parts

| Path | Job |
|---|---|
| `server/safety.ts` | Decides which addresses may be contacted. Fails closed |
| `server/collect.ts` | Reads Windows network state, ping, DNS, SSDP |
| `server/inspect.ts` | Identifies a router from pages that need no login |
| `server/openwrt.ts` | OpenWrt client: sign-in, reading, staged changes |
| `server/filters.ts` | Filter switches mapped to list projects |
| `server/firmware.ts`, `server/platform/flash.ps1` | Verified files and guarded installation |
| `server/scan.ts` | Check of devices for open services |
| `server/changes.ts` | Pure functions: change plans, previews, firewall review |
| `server/managed.ts` | Connections and the apply, keep, undo flow |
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

## How a change works

1. The plan is built from the router's current settings. The preview is made from the same operations that are sent.
2. After confirmation the router's identity is checked again, and the change stops if its settings moved meanwhile.
3. The router's own settings archive is saved. No backup, no change.
4. The change is sent in its own session with a 90 second rollback timer that runs **on the router**.
5. If the router answers, the owner can keep it. Otherwise the timer restores the old settings, even if the PC has lost contact.
6. "Undone" is reported only when the router's settings equal the earlier ones.

## OpenWrt behaviour found by testing

| Behaviour | Handling |
|---|---|
| After a rollback, the rejected edits stay as drafts in the session that made them, and would be sent with the next change | One session per change |
| A web session may not trigger the rollback early | "Let it undo" waits for the timer |
| The last radio's country code is used for every radio, and `00` keeps Wi-Fi off | The country is set on all radios together |
| adblock and banIP do not notice changed settings, and ignore a restart while loading | The app restarts them in turn, also after an undo, and retries failed lists |
| A radio can report "up" while its network is not on air | The network name on air is checked |

## Firmware without a rollback timer

FreshTomato and original firmware have no equivalent, so RouterDeck does not change them.
