# Installation

See the [README](../README.md#install) for downloads.

| | Windows | Mac | Linux |
|---|---|---|---|
| Data | `%APPDATA%\RouterDeck` | `~/Library/Application Support/RouterDeck` | `~/.config/RouterDeck` |
| Remove | Settings > Apps | Delete it from Applications | Delete the file, or `sudo apt remove routerdeck` |

Removing the app keeps your data. Delete the data folder to remove that too.

**Update:** install the new version over the old one. Data is kept.

**From versions before 1.0:** the data in `%USERPROFILE%\Apps\RouterDeck\data` is copied at the first start.

## Releasing a new version

1. Raise `version` in `package.json`, and update `docs/CHANGELOG.md` and `docs/RELEASE_NOTES.md`.
2. Push, and wait for Checks to pass on all three systems.
3. Run the Release workflow. It builds the installers, starts each app as a test, and makes a draft.
4. Install the draft, look at it, then publish.

**Live router tests:** `test/router.live.test.ts` changes a router's settings. It runs only when `ROUTERDECK_TEST_ROUTER`, `ROUTERDECK_TEST_PASSWORD`, `ROUTERDECK_TEST_MOVE` and `ROUTERDECK_TEST_UPLINK` are set. Use a disposable OpenWrt system.
