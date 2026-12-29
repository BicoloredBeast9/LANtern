# Netsteading

A self-hosted canvas to draw and document your home network. You enter everything by hand: the app
does not scan your network or talk to your devices.

It has a device library, ports and connections, VLANs, SSIDs, IP management, search, undo and redo, and
JSON export and import.

## Install

You need Docker with Docker Compose.

1. Copy `.env.example` to `.env`.
2. Set `BIND_ADDRESS` to the LAN address of this machine, for example `192.168.88.10`.
3. Start the app:

   ```sh
   docker compose up -d --build
   ```

4. Open `http://<BIND_ADDRESS>:8080`.

**There is no login.** Everyone on your network can view and change the data. Do not forward a
router port to this app.

## Update

Get the new version of the code, for example with `git pull`, and run:

```sh
docker compose up -d --build
```

If the new version changes the database, the app first writes a backup to `/data/backups` in the
`data` volume. If the backup fails, the database is left untouched and the app does not start; see
`docker compose logs app`. Old backups are never deleted automatically.

`docker compose down` keeps your data. `docker compose down -v` **deletes all data and backups**.

## Restore a backup

This replaces the current data.

1. If an update caused the problem, go back to the previous version of the code first. Otherwise
   the app migrates the restored database again.
2. List the backups and stop the app:

   ```sh
   docker compose exec app ls /data/backups
   docker compose stop app
   ```

   If the app does not start, use `docker compose run --rm app ls /data/backups` for the list.
3. Put the backup back, using a file name from the list:

   ```sh
   docker compose run --rm app sh -c "rm -f /data/network.sqlite-wal /data/network.sqlite-shm && cp /data/backups/FILE_NAME /data/network.sqlite"
   ```

4. Start the app with `docker compose up -d --build`.

## Export and import

- **Export** downloads all data as one readable JSON file.
- **Import** replaces all data with such a file. The app checks the file first and writes a backup to
  `/data/backups` before it changes anything. Undo cannot revert an import; restore that backup instead.

Use an export to move to another machine or to keep a copy outside Docker. Backups on the server are only
made before a database change and before an import, so export now and then. Anyone who has the file can
read your network layout.

## Add a device to the library

Edit `library/devices.json` and reload the page. A port is either a single port with a `name`, or a
numbered range:

```json
{
  "id": "my-switch",
  "name": "My switch",
  "type": "switch",
  "ports": [
    { "prefix": "Port ", "start": 1, "count": 8, "type": "RJ45", "speed": "1G", "poe": "out" },
    { "name": "SFP1", "type": "SFP", "speed": "10G" }
  ]
}
```

- Device `type`: `internet`, `router`, `switch`, `access-point`, `modem`, `ont`, `server`, `sbc`, `vm`, `pc`, `laptop`, `phone`, `other`
- Port `type`: `RJ45`, `SFP`, `SC/APC`, `wifi`, `virtual`, `other`
- `speed` (optional): `10M`, `100M`, `1G`, `2.5G`, `5G`, `10G`, `25G`, `40G`, `100G`
- `poe` (optional): `none`, `in`, `out`, `in/out`

Devices that are already on the canvas do not change.
A device of type `internet` is drawn as a globe, has no ports and can only be on the canvas once. Drag from
its edge, or from a port to the globe, to connect it.

## Search

Type part of a name, IP address or MAC address in the search box (Ctrl+K). Matching devices are highlighted
and the others are dimmed. Enter goes to the next result, Shift+Enter to the previous one and Escape clears
the search. MAC addresses can be typed in any notation.

## VLANs and Wi-Fi

- Add VLANs on the **VLANs** tab. The filter button highlights the connections that carry a VLAN.
- Assign a VLAN by dragging it onto a port, device or connection, or with **Assign to ports**. You can also
  select a port on the canvas and choose its untagged and tagged VLANs there.
- Drag an SSID onto the access point that broadcasts it, or onto a Wi-Fi connection that uses it.
- Add SSIDs on the **Wi-Fi** tab, with their VLAN and the access points that broadcast them. Then select a
  Wi-Fi connection to choose its SSID. Wi-Fi passwords are not stored.
- A connection has the colour of its untagged VLAN, or of its tagged VLAN if it carries only that one.
- You get a warning when the VLANs on both ends differ. A port without any VLAN counts as "not filled in"
  and gives no warning.

## IP addresses

- Add subnets on the **IP** tab, with a gateway, a VLAN and pools. **Show addresses** lists used addresses
  and free ranges.
- Give a device an IP address by selecting it and using **Add IP**, or by dragging a subnet onto it. The app
  suggests a free address outside the dynamic pools, which you can change.
- Types: _static_ is set on the device itself, _DHCP reservation_ is handed out by the DHCP server as a fixed
  address, and _dynamic_ comes from a pool. Only a dynamic address may be left empty.
- You get a warning for duplicate addresses, overlapping pools or subnets, a static address in a dynamic
  pool, and addresses, pools or gateways that do not fit their subnet. Warnings never block saving.
- Only IPv4 is supported.

## Light and dark

The button at the top right switches between automatic, light and dark. Automatic follows your browser.
The choice is saved per browser.

## Development

With Node 24 or newer: `npm install`, then run `npm run dev:server` and `npm run dev:web` in two
terminals. `npm test` runs the tests and `npm run typecheck` checks the types. After changing
`server/db/schema.ts`, run `npm run db:generate` to create a migration. Also raise `FORMAT_VERSION` in
`shared/transfer.ts` and convert older export files there.
