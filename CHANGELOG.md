# Changelog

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
