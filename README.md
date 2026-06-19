# Portainer Control — Home Assistant Add-ons

Repository for the Portainer Control Home Assistant add-on.

## Why raw.githubusercontent.com returns nothing

This repository is **private**. GitHub does not serve raw files publicly for private repos — that URL will always return 404 without authentication.

That does **not** block Home Assistant updates. Supervisor uses **git clone** via your repository URL (with a token), not raw.githubusercontent.com.

## Add repository

**Public repo:**

```
https://github.com/astritzeqiri/portainer-control-ha
```

**Private repo** (required for updates to work):

```
https://astritzeqiri:<GITHUB_TOKEN>@github.com/astritzeqiri/portainer-control-ha
```

Use a GitHub personal access token with **Contents: Read** permission. Without the token, Home Assistant cannot pull new versions and you will need to uninstall/reinstall every time.

## Updating the add-on

1. **Settings → Add-ons → Add-on Store → ⋮ → Check for updates**
2. Open **Portainer Control** — you should see **Update** when a newer `version` in `config.json` is available
3. Click **Update**, then **Restart**

If Update stays greyed out with the same installed/latest version:

- Remove and re-add the repository URL (with token if private)
- **Check for updates** again
- As a last resort: uninstall and reinstall (your configuration is kept)

Enable **Auto update** on the add-on Info tab to apply updates automatically.

See [ADDON_README.md](ADDON_README.md) for configuration details.
