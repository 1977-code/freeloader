# Keep freellmapi running

`delegate_task` only works while freellmapi is up. Running it by hand gets old fast, so start it
on login and restart it if it crashes.

## macOS (launchd)

Use the template in [`examples/launchd/freellmapi.plist.template`](../examples/launchd/freellmapi.plist.template).
Fill in three values and install it:

```bash
NODE=$(command -v node)                 # absolute node path
FREELLMAPI=/absolute/path/to/freellmapi # your freellmapi checkout
UID_NUM=$(id -u)

sed -e "s#__NODE__#$NODE#g" \
    -e "s#__FREELLMAPI__#$FREELLMAPI#g" \
    examples/launchd/freellmapi.plist.template \
    > ~/Library/LaunchAgents/com.freeloader.freellmapi.plist

launchctl bootstrap gui/$UID_NUM ~/Library/LaunchAgents/com.freeloader.freellmapi.plist
launchctl enable  gui/$UID_NUM/com.freeloader.freellmapi
```

Verify, and confirm it binds loopback only:

```bash
curl -s http://localhost:3001/api/ping
lsof -nP -iTCP -sTCP:LISTEN | grep 3001   # expect 127.0.0.1, not *
```

Manage it later:

```bash
launchctl kickstart -k gui/$(id -u)/com.freeloader.freellmapi   # restart
launchctl bootout   gui/$(id -u)/com.freeloader.freellmapi      # stop + unload
```

## Linux (systemd user service)

```ini
# ~/.config/systemd/user/freellmapi.service
[Unit]
Description=freellmapi router
After=network.target

[Service]
WorkingDirectory=/absolute/path/to/freellmapi
ExecStart=/usr/bin/node server/dist/index.js
Restart=always
Environment=HOST=127.0.0.1

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now freellmapi
```

## A note on binding

By default a service like this may listen on `0.0.0.0` — reachable by anything on your network.
For a personal setup you almost certainly want loopback only (`127.0.0.1`). freellmapi honors a
`HOST` env var in recent versions; if yours doesn't, it's a one-line change to its `app.listen(...)`
call. Either way, check with the `lsof` command above.
