# Security policy

## Exposure model

The bridge can consume a shared anonymous free-tier quota and, in `ocserver`
mode, forwards prompts to a local OpenCode server where model tools may execute
commands. Treat the bridge and the OpenCode server as privileged services.

- The bridge defaults to `127.0.0.1`. Non-loopback binds require a strong
  `ZEN_BRIDGE_TOKEN`; otherwise startup is refused.
- All `/v1/*` routes require `Authorization: Bearer <token>`, including when
  bound to loopback. `/health` is intentionally public and minimal.
- The bridge does not provide TLS. Use an authenticating TLS reverse proxy,
  firewall allowlists, and network isolation for remote access.
- Never expose the OpenCode server port directly. Run it as a dedicated
  low-privilege user in a container or restricted working directory.
- Keep input-size and rate limits enabled. Do not place secrets or sensitive
  data in prompts: they are transmitted to the configured upstream provider.
- `ALLOW_INSECURE_REMOTE=1` disables the remote-bind safeguard and is only for
  isolated lab networks.

## Reporting a vulnerability

Use GitHub's private **Security → Report a vulnerability** flow. Do not include
tokens, internal addresses, or exploitable details in a public issue.
