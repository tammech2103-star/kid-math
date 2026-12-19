# RomM server for Kid Math

This deployment runs the official RomM container with persistent local folders for
the ROM library, BIOS/firmware, uploads, configuration, and database. It does not
include any ROM or BIOS files.

## Free cloud option (OCI Always Free)

The Compose stack can run on an Oracle Cloud Always Free Linux VM, but free capacity
is not guaranteed and idle instances can be reclaimed. OCI currently lists up to
2 OCPUs, 12 GB RAM, and 200 GB of combined block storage for eligible Always Free
tenancies. The boot volume consumes part of that 200 GB, so the space left for the
library is smaller. Use only resources marked **Always Free**, and keep an
independent backup of the library and database.

Render Free is not a suitable ROM/BIOS store: its local filesystem is ephemeral
and its free web services cannot attach persistent disks.

## 1. Prepare the VM and DNS

1. Create an OCI Linux VM and keep the SSH private key private.
2. Add a DNS `A` record for a hostname you control (for example
   `romm.example.com`) pointing to the VM's public IPv4 address.
3. Allow inbound TCP ports `22`, `80`, and `443` in the OCI network security
   rules. Do not expose MariaDB publicly.
4. Install Docker Engine and the Docker Compose plugin on the VM.

The `data/` directory below is where the persistent library is stored. If you
attach and mount a separate block volume, place this deployment directory on that
volume before uploading any ROMs.

## 2. Configure secrets

From this directory:

```sh
cp .env.example .env
openssl rand -hex 32
```

Edit `.env`:

- Set `ROMM_DOMAIN` to the DNS hostname.
- Replace all three secret placeholders with unique random values.
- Keep `ROMM_CORS_ALLOWED_ORIGINS` set to the exact Kid Math origin. Do not use
  `*` for the authenticated browser client.

The `.env` file and `data/` are excluded from Git. Never paste passwords, API
tokens, ROMs, or BIOS files into this repository.

## 3. Start RomM

```sh
docker compose --env-file .env up -d
docker compose ps
docker compose logs -f romm
```

Caddy obtains and renews the HTTPS certificate automatically after DNS points to
the VM and ports 80/443 are reachable. Open `https://<ROMM_DOMAIN>` and finish
RomM's first-run admin setup.

## 4. Add ROMs and BIOS

Use RomM's web interface to upload files, or transfer them with SFTP into the
library and run a RomM scan. The default library layout is:

```text
data/library/
├── roms/
│   ├── ps/       # PlayStation / PS1 games
│   └── ps2/      # PlayStation 2 games
└── bios/
    ├── ps/       # PS1 firmware, e.g. a legally obtained dump
    └── ps2/      # PS2 firmware
```

Use only files you are authorized to store. RomM tracks firmware separately from
games and serves it to supported players. The Kid Math browser player can launch
PS1 and fetch its firmware; EmulatorJS in the browser does not support PS2, so PS2
games must be run in a compatible native emulator.

RomM uploads for games and firmware require appropriate user permissions
(`roms.write` and `firmware.write`). Kid Math uses a short-lived, read-scoped
RomM access token for browsing and playing; it does not upload files itself.

## 5. Connect Kid Math

Open Kid Math and enter:

- RomM URL: `https://<ROMM_DOMAIN>`
- Your RomM username and password

Kid Math exchanges the password for a scoped OAuth token and stores the token
only in the current browser session. The password is not saved. If the connection
fails with a network/CORS error, verify the exact `ROMM_CORS_ALLOWED_ORIGINS`
value in `.env`, then apply it:

```sh
docker compose --env-file .env up -d
```

## Backups

Back up `data/library/`, `data/assets/`, `data/config/`, and the MariaDB data
before upgrades or maintenance. Do not rely on an OCI VM being a backup.
