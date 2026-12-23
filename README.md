<p align="center">
  <img src="icon.png" alt="Portainer Control" width="112" />
</p>

<h1 align="center">Portainer Control</h1>

<p align="center">
  Your Docker stacks and containers, controlled from Home Assistant.
</p>

<p align="center">
  <a href="#installation"><img src="https://img.shields.io/badge/Home%20Assistant-App%20(add--on)-41BDF5?style=flat-square" alt="Home Assistant app (add-on)" /></a>
  <a href="#home-assistant-entities"><img src="https://img.shields.io/badge/MQTT-Discovery-660066?style=flat-square" alt="MQTT discovery" /></a>
  <img src="https://img.shields.io/badge/Arch-amd64%20%7C%20aarch64-34D399?style=flat-square" alt="Supports amd64 and aarch64" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#home-assistant-entities">Entities</a> ·
  <a href="DOCS.md">Configuration</a>
</p>

Browse your **Portainer** stacks from the Home Assistant sidebar, start, stop or restart their containers, and redeploy a stack with fresh images. Pick the containers and stacks you care about, and they become **Home Assistant devices** you can use on dashboards and in automations.

**Portainer keeps managing Docker. Home Assistant gets the buttons.** The app talks to the Portainer you already run, so nothing needs installing on your Docker hosts.

## Features

- **Stacks at a glance** — every stack with its status and number of containers.
- **Container controls** — start, stop and restart individual containers.
- **Stack updates** — redeploy a Compose stack from its current file, with the option to re-pull its images first.
- **Home Assistant entities** — expose only the containers and stacks you choose, under names you choose, through MQTT discovery.
- **Survives updates** — when a container is recreated, its entities follow it, so your dashboards and automations keep working.
- **Your choice of sign-in** — Portainer API key (recommended), username and password, or access token.
- **Private by default** — the web page opens only through Home Assistant, with no extra port. MQTT is off until you turn it on.

## Screenshots

<p align="center">
  <img src="screenshots/containers.webp" alt="Containers of a media stack with their state, Home Assistant checkboxes, custom names, and start, stop and restart buttons" width="100%" />
  <br />
  <sub><b>Stack page</b>: control each container and choose what appears in Home Assistant.</sub>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/stacks.webp" alt="List of seven Compose stacks with their status and container count" />
      <br />
      <sub><b>Stacks</b>: everything Portainer runs in the selected environment.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/update-stack.webp" alt="Confirmation dialog for updating a stack, with a re-pull image option" />
      <br />
      <sub><b>Stack update</b>: redeploy, and re-pull the images if you want to.</sub>
    </td>
  </tr>
</table>

<sub>The screenshots show sample data.</sub>

## Installation

You'll need:

- **Home Assistant with app (add-on) support**, such as Home Assistant OS, on `amd64` or `aarch64`.
- **Portainer**, reachable from Home Assistant, with an account or API key that can manage the environment.
- **An MQTT broker** and the Home Assistant MQTT integration, only if you want entities.

### 1. Add the repository

[![Add the repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fastritzeqiri%2Fportainer-control-ha)

<details>
<summary>Add the repository manually</summary>

1. Go to **Settings → Apps** (called **Add-ons** in older versions) and open the store.
2. Open the **⋮** menu and select **Repositories**.
3. Add `https://github.com/astritzeqiri/portainer-control-ha`.

</details>

### 2. Install and connect

1. Install **Portainer Control** from the store.
2. On the **Configuration** tab, enter your Portainer URL and sign-in details:

   ```yaml
   portainer_base_url: https://portainer.example.com:9443
   endpoint_id: 0        # 0 = use the first environment
   verify_ssl: true
   auth:
     mode: api_key
     api_key: your-portainer-api-key
   ```

3. Start the app and select **Open Web UI**.

[DOCS.md](DOCS.md) covers every option, including MQTT.

## Home Assistant entities

Turn on MQTT in the configuration and restart the app. Then open a stack and tick **HA** next to a container, or **Expose stack update in Home Assistant** for the stack itself. Each one becomes a device:

| Device | Entity | What it does |
| --- | --- | --- |
| Container | Status | Shows the state, such as `running` or `exited` |
| Container | Start, Stop, Restart | Controls the container |
| Stack | Update | Redeploys the stack |
| Stack | Update (re-pull image) | Pulls the images again, then redeploys |

For example, to restart a container every Monday morning:

```yaml
automation:
  - alias: Restart Jellyfin weekly
    triggers:
      - trigger: time
        at: "04:00:00"
    conditions:
      - condition: time
        weekday: [mon]
    actions:
      - action: button.press
        target:
          entity_id: button.media_jellyfin_restart
```

## Good to know

- **Compose stacks only.** Swarm services are not supported.
- **One environment at a time.** Set `endpoint_id` to choose which one.
- **Status is not polled.** It updates when you use the app, open a stack or restart the app. A container stopped elsewhere can show its old status until then.
- **Renaming breaks the link.** Entities follow a container by its stack and container name. If either changes, select the container again.

## Security

Anyone who can publish to your MQTT broker's command topics can press the buttons you expose, so restrict access to it. Give the Portainer account only the permissions it needs, and never publish the app's port directly. See [security in DOCS.md](DOCS.md#security), and [SECURITY.md](SECURITY.md) to report a vulnerability.

## Development

Requires Node.js 24.

```sh
cd app
npm ci
npm test
npm run build
```

See the [changelog](CHANGELOG.md) for what's new, or the [project page](https://astrit.dev/portainer-control/).

## License

[MIT](LICENSE). This is an unofficial community project, not affiliated with Portainer or Home Assistant.
