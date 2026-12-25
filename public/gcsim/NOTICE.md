# gcsim combat engine

Original, unmodified gcsim WebAssembly binary, built by the upstream project at commit `f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b`.

- Executable: https://gcsim.app/api/wasm/main/f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b/main.wasm
- Corresponding source: https://github.com/genshinsim/gcsim/tree/f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b
- Copyright (c) 2021 The gcsim contributors. Licensed under GNU AGPL v3 or later. See LICENSE.txt. The engine comes without warranty.
- `engine.wasm.gz` is gzip transport compression of the upstream binary. `wasm_exec.js` is the matching upstream Go runtime. `worker.js` is TeyTey's message adapter.
- `src/gcsimCatalog.json` maps numeric data identifiers to upstream character, weapon and artifact keys at the same commit.

Supplemental numeric talent data comes from genshin-db 5.2.18 (game data v7.3); see GENSHIN_DB_LICENSE.txt and https://github.com/theBowja/genshin-db. The Manekin/Manekina coefficient tables come from https://genshinimpact.th.gl/db/characters/char_10000117 and https://genshinimpact.th.gl/db/characters/char_10000118.
