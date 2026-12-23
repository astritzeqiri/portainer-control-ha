# Portainer Control

A Home Assistant app to manage Portainer stacks and Docker containers.

[![Add repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fastritzeqiri%2Fportainer-control-ha)

## Features

- Browse stacks, container counts and current status.
- Start, stop and restart individual containers.
- Redeploy Compose stacks, optionally pulling newer images.
- Expose selected containers and stack update buttons via MQTT.
- Receive live updates from actions through Server-Sent Events.

## Installation

1. Open Home Assistant → Settings → Apps (Add-ons) → App store → Repositories.
2. Add `https://github.com/astritzeqiri/portainer-control-ha`.
3. Install **Portainer Control**, configure your Portainer URL and credentials, then start the app.
4. Open its web UI via Home Assistant. No extra port or GitHub token is required.

See [configuration and security](DOCS.md) for all options and MQTT setup.

## Screenshots

Illustrative sample data from the add-on interface.

![Stack overview](screenshots/stacks.webp)

![Container detail](screenshots/containers.webp)

[Project page](https://astrit.dev/portainer-control/).

## Development

Requires Node.js 24 LTS.

```sh
cd app
npm ci
npm test
npm run build
npm audit
```

This app relies on Home Assistant Ingress for browser authentication. Do not expose it directly.

## License

MIT — [LICENSE](LICENSE). Unofficial community project, not affiliated with Portainer or Home Assistant.
