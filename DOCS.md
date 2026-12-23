# Configuration

Install from the repository listed in [README.md](README.md). Open the app Configuration tab, save settings and restart.

```yaml
portainer_base_url: https://portainer.example.com:9443
endpoint_id: 0
verify_ssl: true
auth:
  mode: api_key
  username: ""
  password: ""
  token: ""
  api_key: ""
mqtt:
  enabled: false
  url: mqtts://broker.example.com:8883
  username: ""
  password: ""
  discovery_prefix: homeassistant
  base_topic: portainer_control
```

- **Portainer URL:** use HTTPS and keep certificate verification enabled. HTTP and disabling verification are insecure on untrusted networks.
- **Environment ID:** 0 automatically selects the first available environment; specify an ID for multi-environment installations.
- **Auth mode:** API key (recommended, scoped to only required environments), username/password, or JWT token. Never share credentials in issues.
- **MQTT:** optional. Configure the broker, then select which containers and stacks to expose. Restrict publish access to command topics via broker ACLs; anyone with publish access can invoke the exposed controls. Use a protected TLS broker with a separate account. Do not retain commands. Do not share discovery topics across installations.

## Updating

Use Home Assistant's app store update controls. Existing private-repository users should replace their token-bearing repository URL with the public URL and revoke unused tokens. Back up app options and data before changing repositories.

Existing unique MQTT selections preserve their original object IDs. New selections use stable resource IDs. If existing selections collide, their commands are blocked and colliding discovery entries are removed on reconnect. Disable and re-enable those selections to recreate independent entities; update any affected automations.

When a container is recreated, for example by a stack update, its selection follows it as long as the stack and container name stay the same. If either changes, select the container again.

## Security

The app is accessible only through Home Assistant Ingress. Do not map the web port or publish it directly on the Internet. Credentials are stored in Home Assistant app configuration. Use least privilege for your Portainer account and review which containers are exposed to MQTT.
