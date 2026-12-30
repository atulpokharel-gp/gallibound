# Monsoon Roads V4 local releases

Use a release snapshot instead of serving the actively edited V4 folder. Keep the public-facing local game address at **http://127.0.0.1:8793/**. Do not run a second service on that port or stop a process unless you have identified it as the previous Monsoon Roads server.

## Prepare a new release

Keep each public asset in the static route table in `serve.mjs`. When updating the Places catalog, register each new map there alongside the index. The snapshot copies the listed maps and credits into its own `release-deps` directory. It leaves raw OSM responses and material archives out of the build.

From the `visual-v4` directory, **after editing agents finish**:

```powershell
node .\local-release.mjs inspect
node .\local-release.mjs snapshot
```

The first command is read-only. The second returns JSON with `dir`, `buildId`, `files`, and `routes`, for example a sibling `visual-v4-release-<buildId>` folder. A snapshot copies only the explicit HTTP routes, imported NPC server modules, and required package metadata/licenses. Shared dependencies and map data are copied into its own release-deps folder; future edits to V2/V3/V4 no longer alter this release. Source changes detected during copy, missing route files/imports, duplicate routes, failed JavaScript parsing, or mismatched hashes abort preparation. A failed preparation leaves an isolated .building candidate, never a promoted release. Do not reuse a candidate.

Only the copied serve.mjs is adjusted: exact copied asset paths, immutable build identity, and recordings directed back to visual-v4/recordings. The active source and existing clips are not modified. No .env, logs, recordings, source-assets, credential files, unused npm package trees, or smoke script are included. Releases are immutable by convention, not a filesystem access-control boundary: the manifest detects changed/additional/missing files before launch.

Verify the exact returned path:

```powershell
node .\local-release.mjs verify "<release-dir>"
```

Do not replace the existing release while testing. To test on a confirmed free loopback port, launch with a process environment that has no OpenAI key and choose that port; the canonical port remains untouched.

## Launch the chosen release

After the old, identified Monsoon process is stopped, launch explicitly:

```powershell
node .\local-release.mjs launch "<release-dir>" 8793
```

This revalidates every manifest hash and launches only on loopback. The public voice handler ignores ambient API keys and uses local dialogue. Do not launch a live paid provider smoke test as part of release verification.

From a separate terminal, check unique identity:

```powershell
Invoke-RestMethod http://127.0.0.1:8793/build-id
(Invoke-WebRequest http://127.0.0.1:8793/).Headers['x-monsoon-build-id']
```

The two build IDs must agree with the snapshot JSON. Refresh the browser only when you choose to switch releases. A failed new launch does not delete or alter the old snapshot; verify and restart the old release on 8793 to roll back. The script never automatically stops another server, restarts an existing game, publishes anything, calls OpenAI, or recursively deletes folders.

## Tests

`node --test test/local-release.test.mjs` creates small synthetic fixtures under the system temp directory, builds a snapshot, verifies no mutable/private files are copied, launches only an isolated randomly chosen loopback port with a blank provider credential, confirms route/build headers, verifies dependency isolation after edits, tests tamper detection, and checks that missing modules do not create a promoted release. Fixture directories are retained as temporary evidence rather than recursively deleted. The actual source inspection verifies explicit route files and statically resolvable browser imports/literal asset paths; it is not a complete substitute for a real gameplay smoke test on the chosen final release.

