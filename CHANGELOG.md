# Changelog

## 0.1.9

- Keep Home Assistant entities working after a stack update recreates a
  container. Entities now follow the container to its new ID and keep their
  names, entity IDs and automations.
- Remove leftover duplicate entities for containers that were selected again
  after being recreated.
- Upgrade the web interface to React 19.

## 0.1.8

- First public release.
- Restrict web access to Home Assistant Ingress and remove direct port mapping.
- Validate resource IDs, check stack ownership, reject redirects and sanitize upstream errors.
- Prevent retained MQTT commands and ambiguous targets; preserve existing unique MQTT selections.
- Refresh dependencies, configuration documentation and public update checking.

## 0.1.7

- Fix doubled entity names and entity ids in Home Assistant for both container
  and stack entities. Each entity now uses `has_entity_name` with a short
  per-function name (Status, Start, Stop, Restart, Update, Update (re-pull
  image)), so Home Assistant composes the name from the device once (e.g.
  `Forgejo Server Status` / `sensor.forgejo_server_status`) instead of
  repeating the display name (`Forgejo Server Forgejo Server Status`).

## 0.1.6

- Expose stack updates to Home Assistant over MQTT. Enabling **Expose stack
  update in Home Assistant** on a stack creates two HA buttons: **Update** and
  **Update (re-pull image)**, which trigger a stack redeploy the same way the
  in-app dialog does.

## 0.1.5

- Add an **Update the stack** action to the stack detail page, mirroring
  Portainer's own dialog. It opens a confirmation modal with a **Re-pull image
  and redeploy** toggle and redeploys the stack via Portainer.

## 0.1.4

- Flatten the repository to a root add-on layout.
- Disable the public raw version-update check (does not work for private repos).

## 0.1.3

- Add per-container MQTT selection so individual containers can be exposed as
  Home Assistant entities.

## 0.1.2

- Restructure the repository to the standard Home Assistant add-on layout.
- Fix Ingress API paths by using relative fetch URLs.

## 0.1.0

- Initial Portainer Control Home Assistant add-on: list and control Portainer
  stacks and containers, with MQTT integration and real-time updates.
