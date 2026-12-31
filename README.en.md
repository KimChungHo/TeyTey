[한국어](README.md) | **English** | [日本語](README.ja.md)

# TeyTey

TeyTey is a web tool for viewing your Genshin Impact characters and equipment imported from HoYoLAB, reviewing your builds, and analyzing party DPS (damage per second).

**[Open TeyTey](https://teytey.app/)**

## Getting started

When you visit without saved data, **Demo mode** opens with 14 sample characters covering all seven elements (Lv. 90, C0, Lv. 1 talents, recommended weapons and +20 artifacts). You can review builds and run DPS simulations. Demo gear and stats are illustrative. Import your own data to switch to your personal character collection.

### Import your data from HoYoLAB

**[Install TeyTey Sync from the Chrome Web Store](https://chromewebstore.google.com/detail/teytey-sync/jgeeimhemaogimgmppglppajnfjlfbil)**

1. Install the TeyTey Sync browser extension.
2. Sign in to HoYoLAB and open the character list in your Genshin Impact Battle Chronicle.
3. Select **Fetch & sync characters** in the extension.
4. Once TeyTey opens, you can view your synced characters and equipment.

If you already have a JSON export from TeyTey Sync or a TeyTey backup, select **Import** at the top of the website and choose your file.

## Features

- **Character collection** — Search your characters by name, filter by element or weapon type, and sort by level, name, or artifact value.
- **Character details** — View levels, constellations, talents, detailed stats, equipped weapons and refinement ranks, and artifact sets and stats.
- **Artifact evaluation** — See individual artifact scores and total artifact value based on character-specific effective substat weights.
- **DPS analysis** — Simulate combat with an individual character or a party of up to four using your imported equipment.
- **Build cards** — Select **Save card** on a character's details page to download a PNG of the build.
- **Save party card** — Download a PNG containing party members' builds, detailed stats, and DPS results.
- **Save all** — After a party DPS simulation, download the party card, rotation, combat conditions, and full damage analysis in a single PNG image.
- **Backup and restore** — Save character data, edits, party presets, and custom cycles in a JSON file and import it again later.
- **Multilingual support** — Switch between Korean, English, and Japanese at the top of the website.

## How to run a DPS simulation

1. Select **DPS Analysis** above the character list.
2. Choose one to four characters. Drag party members to change their rotation order.
3. Select **Confirm**, then set the combat conditions, including duration, enemy level and resistance, and talent levels.
4. Select **Run DPS simulation** or **Run party DPS simulation** to view the results.

Results include average DPS, total damage, and cumulative damage over time. Party simulations also show each character's damage share, elemental reactions, and swap history.

Party simulations require characters supported by gcsim. Some characters are available for solo simulations only. Results are based on automatic rotations against a single enemy and may differ from actual gameplay. Some character and equipment effects are partially supported or approximated.

### Saving party DPS results as an image

Select **Save party card** on the party screen to download a PNG containing each member's equipment, talents, detailed stats, average party DPS, total damage, and duration. Once the party DPS simulation is complete, the adjacent **Save all** button becomes available. It saves the party card and the following analysis details together in a single PNG image.

- Rotation (basic attack patterns or custom startup and repeating cycles)
- Combat conditions (duration, enemy level and resistance, starting energy, etc.)
- Cumulative damage graph and character swap timeline
- DPS, damage, damage share, field time, and action counts for each character
- Elemental reaction records
- E/Q cast log (representative sample)
- Detailed damage and hit counts by damage source for every party member

## Data storage and privacy

- Your latest imported character data and language catalogs are saved in your current browser.
- Your data will be available when you return. After changing equipment, sync again with TeyTey Sync to update it.
- Select **Backup** to download a JSON file containing the original character data, language catalogs, character edits, party presets, and custom cycles (including startup cycles and named presets) for personal and demo modes. Restore it through **Import** on another device or browser. Matching character edits, presets, and cycles for the same party are updated from the backup, while other saved entries are retained.
- Clearing the website's stored data removes your saved data from that browser.
- The default TeyTey viewer processes game data in your browser without storing it on a developer server.

See the [Privacy Policy](https://teytey.app/privacy.html) for details.

## Frequently asked questions

**Why is my character list empty?**

Sync your characters with TeyTey Sync or import an existing JSON file.

**Why are some character or equipment names missing translations?**

Sync again with the extension or import a language catalog JSON file.

**Why haven't my equipment changes appeared?**

Check your latest character information on HoYoLAB and fetch the data again using the extension.

## Feedback and credits

- [Report a TeyTey issue or suggest a feature](https://github.com/KimChungHo/TeyTey/issues)
- [TeyTey Sync browser extension (Chrome Web Store)](https://chromewebstore.google.com/detail/teytey-sync/jgeeimhemaogimgmppglppajnfjlfbil)
- [gcsim combat simulation engine](https://github.com/genshinsim/gcsim) and [engine license and modifications](public/gcsim/NOTICE.md)
- [genshin-db game data](https://github.com/theBowja/genshin-db)

TeyTey is an unofficial fan project and is not affiliated with HoYoverse.

## License and source code

TeyTey is licensed under [AGPL-3.0-or-later](LICENSE). You may use, modify and redistribute it under the license terms. The software comes without warranty.

- [Download the deployed version's complete corresponding source](https://teytey.app/source/teytey-source.tar.gz)
- [Build from source](SOURCE_BUILD.md)
- [Copyright and third-party license notices](NOTICE.md)
