# TeyTey

Copyright (c) 2026 TeyTey contributors.

TeyTey is licensed under the GNU Affero General Public License, version 3 or any later version (SPDX: `AGPL-3.0-or-later`). You may use, copy, modify and redistribute the program under the terms of the [GNU AGPL](LICENSE). It is distributed without warranty.

The license applies to the TeyTey codebase, including its DPS integration and modifications to gcsim. Third-party software retains its original copyright and license notices.

- [gcsim engine, modification history and build details](public/gcsim/NOTICE.md)
- [GNU AGPL notice for gcsim](public/gcsim/LICENSE.txt)
- [Original MIT notice for gcsim](public/gcsim/LICENSE-MIT.txt)
- [Go runtime BSD license](public/gcsim/GO_LICENSE.txt)
- [genshin-db MIT license](public/gcsim/GENSHIN_DB_LICENSE.txt)
- Demo character base stats at level 90 and ascension phase 6, character metadata, and additional character and equipment image identifiers are derived from [genshin-db 5.2.18 (game data 7.3)](https://www.npmjs.com/package/genshin-db/v/5.2.18). Some game item images use [Enka.Network’s public game icon service](https://github.com/EnkaNetwork/API-docs/blob/master/docs/gi/api.md#icons-and-images).
- The demo equipment selections use representative builds from [Genshin.gg](https://genshin.gg/characters/), [KQM](https://keqingmains.com/) and [GameWith](https://gamewith.net/genshin-impact/). Each selection records its guide URL in `src/demoBuilds.json`.
- The artifact scoring and demo stat selections use character recommendations from [Genshin Builds by Genshin Impact Helper Team](https://genshin-impact-helper-team.github.io/genshin-builds/en/) and available [KQM](https://keqingmains.com/) guides, with [GameWith](https://gamewith.net/genshin-impact/), [Icy Veins](https://www.icy-veins.com/genshin-impact/) and [Mobalytics](https://mobalytics.gg/genshin-impact) as recommendation or cross-check sources for characters without an applicable guide. Individual sources and TeyTey's priority groups are in `src/characterProfiles.ts`.
- [JavaScript dependency versions and license identifiers](package-lock.json)
- [Version-specific upstream source links for browser dependencies](public/browser-sources.json)

The production site offers a free [corresponding source archive](https://teytey.app/source/teytey-source.tar.gz), including TeyTey, the modified gcsim engine and the release build instructions. See [SOURCE_BUILD.md](SOURCE_BUILD.md) to rebuild it.
