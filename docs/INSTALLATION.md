# Installation

## RouterDeck

```powershell
npm ci
npm test
npm run build
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

| Item | Place |
|---|---|
| App | `%USERPROFILE%\Apps\RouterDeck` |
| Data, history and backups | `%USERPROFILE%\Apps\RouterDeck\data` |
| Shortcut | Start menu, RouterDeck |

**Use:** closing the window leaves monitoring running. Stop it under Settings. It does not start with Windows.

**Update:** stop it under Settings, then `git pull` and repeat the commands above. Data is kept.

**Back up its data:** stop it, then copy the `data` folder.

**Remove:** run `uninstall.ps1` in the app folder. Add `-RemoveData` to delete history and stored backups too.

**Settings:** `ROUTERDECK_PORT` and `ROUTERDECK_DATA` change the port and data folder when running `npm start`. The shortcut always uses port 47800.

**Live router tests:** `test/router.live.test.ts` changes a router's settings, so it only runs when `ROUTERDECK_TEST_ROUTER`, `ROUTERDECK_TEST_PASSWORD` and `ROUTERDECK_TEST_MOVE` are set. Use a disposable OpenWrt system.

**No Wi-Fi results:** turn on Location for desktop apps in Settings > Privacy & security > Location.

## Router firmware

There are deliberately no flashing steps here. They will be written per device after its revision is verified and its recovery method rehearsed.
