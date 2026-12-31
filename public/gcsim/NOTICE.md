# gcsim combat engine

Customized gcsim WebAssembly binary based on upstream commit `f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b`. TeyTey added Kachina and Anastasya on 2026-12-25 and updated Anastasya's combat behavior on 2026-12-26.

- Base source: https://github.com/genshinsim/gcsim/tree/f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b
- Corresponding modifications: [teytey-engine.patch](teytey-engine.patch)
- Kachina implementation adapted from https://github.com/genshinsim/gcsim/pull/2697 (commit `72cff353067312bcb182f4bd61e6135bc8170e93`).
- Anastasya stats and talent coefficients: genshin-db v5.2.18 and https://gi.gachabase.net/characters/10000149/anastasya/release/7.3.0/49815652?lang=en. Seal recovery gauge values follow the released-character analysis at https://www.taptap.cn/moment/882234918409603758. Love seals Anastasya for up to 20 seconds and Stellar damage hits accelerate recovery. Honor seals allies for up to 14 seconds with a shared gauge accelerated by the five normal-attack stages. Each ally has an independent Doom charge and Accolade return time. Animation timings and the eight-second unsealing skill window are approximated, with partial constellation and Stellar effects.
- Copyright (c) 2021 The gcsim contributors. TeyTey modifications are licensed under GNU AGPL v3 or later. See [LICENSE.txt](LICENSE.txt). The engine comes without warranty; recipients may copy, modify and redistribute it under the license terms.
- Original MIT-licensed gcsim contributions retain their [MIT notice](LICENSE-MIT.txt).
- The Go runtime is distributed under its [BSD license](GO_LICENSE.txt).
- `engine.wasm.gz` is gzip transport compression of the customized binary. `wasm_exec.js` is the matching Go runtime. `worker.js` is TeyTey's message adapter. The [engine build manifest](engine-build.json) records the source and binary checksums.
- `src/gcsimCatalog.json` maps numeric data identifiers to the engine's character, weapon and artifact keys.

The [complete corresponding source archive](../source/teytey-source.tar.gz) is provided alongside the production binary at no charge. It contains the TeyTey source, the patched gcsim source and vendored Go dependencies, and the release build scripts and instructions. See the [project license and source information](../licenses.html).

To rebuild from the archive, use its `engine-source` directory and Go 1.27.0. Run `GOOS=js GOARCH=wasm go build -mod=vendor -trimpath -buildvcs=false -o main.wasm ./cmd/wasm` there. Gzip the resulting `main.wasm` for transport. The original base commit and patch are also available above.

Supplemental numeric talent data, localized character talent names, and weapon and artifact effect names come from genshin-db 5.2.18 (game data v7.3); see GENSHIN_DB_LICENSE.txt and https://github.com/theBowja/genshin-db. The Manekin/Manekina coefficient tables come from https://genshinimpact.th.gl/db/characters/char_10000117 and https://genshinimpact.th.gl/db/characters/char_10000118. Their Korean and Japanese talent names come from https://gi.gachabase.net/characters/10000118/11802/manekina/beta/7.0.53/47931186?lang=ko and https://gi.gachabase.net/characters/10000118/11808/manekina/release/6.7.0/46033009?lang=ja.
