# Portainer Control

A Home Assistant add-on to control Portainer stacks and containers. View status, start/stop/restart services, and integrate with Home Assistant via MQTT.

## Features (planned)

- View all stacks and containers with their status
- Start/stop/restart stacks and individual containers
- Update a stack, with an optional re-pull image and redeploy
- MQTT integration for Home Assistant
- Real-time updates via Server-Sent Events

## Add-on Repository (Home Assistant)

Add this repository to Home Assistant to get official update notifications:

```
https://github.com/astritzeqiri/portainer-control-ha
```

## Configuration

Configure the add-on in Home Assistant:

1. Go to Settings → Add-ons → Portainer Control.
2. Open the Configuration tab.
3. Fill in the options below and click Save.
4. Restart the add-on.

Options:

- `portainer_base_url`: URL of your Portainer instance
- `endpoint_id`: Portainer environment ID (`0` = auto-select first endpoint)
- `verify_ssl`: Whether to verify SSL certificates
- `auth`: Authentication settings (`password`, `token`, or `api_key` mode)
- `mqtt`: MQTT settings for Home Assistant integration

Auth options:

- `mode`: `password`, `token`, or `api_key`
- `username` / `password`: Portainer credentials (required for `password` mode)
- `token`: Portainer JWT (required for `token` mode)
- `api_key`: Portainer API key (required for `api_key` mode)

Example configuration:

```yaml
portainer_base_url: http://portainer.local:9000
endpoint_id: 0
verify_ssl: true
auth:
  mode: password
  username: admin
  password: your_password
  token: ""
  api_key: ""
mqtt:
  enabled: false
  url: mqtt://mqtt.local:1883
  username: ""
  password: ""
  discovery_prefix: homeassistant
  base_topic: portainer_control
```
