# node-events-async

`AsyncEventEmitter`: Node.js `EventEmitter` with async emit methods (`emitAsync`, `emitAsyncSafe`,
`emitAsyncSerial`, `emitAsyncSerialSafe`) and a synchronous `emitSafe`. Kind: library, published to
npm as `node-events-async`.

A handoff note between sessions goes to `.claude/local/handoff.md` (git-ignored); a new session reads it first.

## Layout

- `src/index.ts`: the whole library (class, typings and the interface merged onto `EventEmitter`).
- `test/`: mocha specs (`*.spec.ts`), run through `@swc-node/register`, and `typings.check.ts`, type
  tests that only `npm run compile` checks (`@ts-expect-error` lines must fail to compile).
- `support/postbuild.cjs`: writes `build/package.json` and copies `README.md` and `LICENSE` into
  `build/` after `tsc`.
- `build/`: compiled output; npm publishes from here (`publishConfig.directory`).

## Commands

npm is the package manager (`package-lock.json`).

- `npm run lint`, `npm run check` (madge circular check), `npm run compile` (`tsc --noEmit`)
- `npm test`, `npm run citest` (with c8 coverage)
- `npm run build` (runs lint and clean first, then `tsc -b tsconfig-build.json` and postbuild)

## Release

Releases run from `main` through `.github/workflows/release.yml` (`node-release.yaml@v3`). rman
picks the version from the Conventional Commits since the last `v*` tag, builds and publishes
`build/` to npm through Trusted Publishing (no `NPM_TOKEN`). rman also writes `CHANGELOG.md` into
the release commit (`"rman": { "version": { "changelog": true } }` in `package.json`). Do not bump
the version, tag or edit `CHANGELOG.md` by hand.

## Traps

- `emit` is overridden: an `error` event with no `error` listener returns `false` instead of
  throwing (opra, sqb and node-hl7v2 forward errors with plain `emit('error')`).
- The emit methods read listeners with `listenersOf()` and call them with `callAsync()` (both in
  `src/index.ts`), so `this` is the emitter and a synchronous throw becomes a rejection.
