# Security policy

## Supported versions
Only the latest state of the `main` branch is maintained.

## Reporting a vulnerability
Please **do not open a public issue**. Use GitHub's private reporting: tab **Security** →
**Report a vulnerability**.

Include the affected part, steps to reproduce and the possible impact. This is a hobby project, so there is no
fixed response time, but reports are taken seriously.

## Testing
Test on your own installation. Do not attack, load-test or scan the public server `mobstacle.rickert.cc`, and do
not access other players' data.

## Running a server safely
- Set long, unique passwords and keep `.env` out of version control.
- Expose the game only through HTTPS ([docs/https.md](docs/https.md)) and keep `/admin` in your local network.
- Keep base images and dependencies up to date.
