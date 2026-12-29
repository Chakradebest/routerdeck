# System architecture

```mermaid
flowchart TB
  WIN[Desktop window<br>Electron] --> UI[Interface<br>React]
  UI -->|loopback HTTP, session token| API[API server]
  API --> ENG[Engine<br>schedules, analysis, findings]
  ENG --> DB[(SQLite)]
  ENG --> PC[System readers<br>Windows, macOS, Linux]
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
| `desktop/` | Window, tray, icon, moving old data, protected storage for passwords |
| `server/app.ts` | Starts the engine on a free private port |
| `server/platform/` | Reads the network of each system. `parse.ts` turns every system's output into one shape |
| `server/safety.ts` | Decides which addresses may be contacted. Fails closed |
| `server/catalog.ts`, `compat.ts` | What each router can do |
| `server/openwrt.ts`, `changes.ts`, `managed.ts` | OpenWrt client, change plans, and the apply, keep, undo flow |
| `server/filters.ts`, `firmware.ts`, `scan.ts` | Filter switches, firmware installation, device check |
| `web/src/journey.ts` | The step system: what is done and what comes next |
| `tools/` | Builds the app, icons, catalogue and the files inside the Windows installer |

## Technology choices

| Choice | Reason |
|---|---|
| Electron | Carries its own Node.js and SQLite, so one engine runs on all three systems and users install one file |
| Engine on 127.0.0.1 with a random port and token | The window is an ordinary web page without system access |
| Catalogue inside the app | Works offline. `npm run catalog` refreshes it |
| No update service | The app contacts nothing by itself except ping and DNS checks |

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

FreshTomato has no equivalent, so RouterDeck does not change it.

Linksys firmware has none either. `server/linksys.ts` therefore keeps the earlier settings in memory, sends one change, reads the router until it shows the change, and offers to put the old settings back. It can change Wi-Fi, the guest network and the router password, and restart the router. A test limits it to these actions. Older Cisco and Linksys models use HNAP in `server/hnap.ts`, on the same base. An empty field clears a setting there, so every value is sent back. Other original firmware is never signed in to.
