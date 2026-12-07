# ACS Storage Profile V1

Baseline: cached origin/main at 6609b6d. Contract: ALCO_STORAGE_STANDARD_V1.md.

| Area | Baseline evidence | Data-loss risk |
| --- | --- | --- |
| Projects and local document collections | src/lib/firebase.ts, MockFirestore API and alco_local_db | Quota fallback truncates media, drops older projects and may report success for volatile state. Existing valid localStorage takes precedence over memory and session fallbacks, hiding newer saves. Corrupt JSON can be treated as an empty database and later overwritten. |
| Electron origin and IPC | electron/main.cjs and preload.cjs | Production uses a new loopback port, and the dev default changed to 3101. Chromium Web Storage is origin-specific. Existing IPC only provides licensing and Electron detection. |
| Recovery limits | localStorage and sessionStorage legacy stores | Only current-origin data can be migrated directly. Exports from a previous running origin can be re-imported. Old data inaccessible to the current origin, previously pruned payloads and expired session data cannot be reconstructed by this release. |
| Profile, UGC and landing drafts | ProductEntryGateway.tsx, AdsContentStep.tsx, LandingBuilder.tsx | Browser-backed auxiliary data is also origin-sensitive. Profile and draft writes are separate from project persistence. |
| UI state and navigation | ProjectContext.tsx, App.tsx, Sidebar.tsx, Dashboard.tsx | Active project pointer, UI toggles and development settings can reset on origin changes. |
| Credentials and license | ApiKeyModal.tsx, aiService.ts, electron/licenseVerifier.cjs | Gemini key is browser-origin scoped. Desktop license already has a separate userData file and must stay separate from project export and migration. |
| Project import/export | Dashboard.tsx and projectSchema.ts | Legacy JSON imports individually, allowing partial success. Shape validation is permissive. Download initiation provides no evidence of a completed backup. Blueprint/release output is a different contract. |

Desktop project data uses the existing document-map shape under userData, with one authoritative file. Web project data stays in localStorage. Desktop legacy migration validates current-origin values before creating the file, keeps the sources intact and refuses conflicting legacy copies rather than silently choosing one. The project restore flow imports copies with new IDs, retains the old active database as a snapshot and commits the entire batch together. Cloud backup is deferred.

## Operating profile

- Desktop authoritative file: Electron userData/acs-storage/projects-v1.json. The file suffix versions the container. Existing Firestore-style document paths and project data remain as-is. This includes branding configuration and the product, niche, angle, offer and copy collections. IPC accepts only the application main frame at its current loopback origin. It accepts no caller-supplied paths.
- Desktop writes: single-instance app, renderer and main-process write queues, exact expected-state comparison, temporary file in the destination directory, flush, read-back, atomic replace and read-back. A failed post-replace verification attempts rollback and verifies it. Unsaved operations in a renderer that crashes before sending to IPC are outside these guarantees.
- Web authoritative file equivalent: alco_local_db in localStorage. Existing storage type and origin rules still apply. Session fallback is considered only when active data is missing. Restore snapshots use alco_local_db_before_restore and require enough quota. Separate web tabs do not share a write queue and simultaneous edits are outside the verified matrix.
- First desktop access validates legacy data before creating the new file. It leaves localStorage and sessionStorage intact. Existing V1 desktop data takes precedence. For a historical origin, use a JSON backup exported from that origin if it remains accessible. Automatic discovery of old Electron random ports has not been implemented. Selected auxiliary data, including the onboarding profile, UGC character library and standalone Landing Builder drafts, still depends on renderer storage origin.
- Project backup is on demand per project. Versioned exports append appId, schema and format versions, UTC creation time, pseudonymous device and backup IDs, and SHA-256. Older object and array exports remain accepted after shape validation, with no integrity claim for metadata-free files. New exports require Web Crypto in the application context. License files and the Gemini key are outside the project export path. Blueprint and release exports are independent handoff formats.
- Restore previews names and count, confirms explicitly, snapshots the existing map, and appends copies under fresh IDs in one write. Desktop snapshot files are retained with unique names. Web keeps its latest pre-restore snapshot. Snapshots share the active device failure domain. Existing corruption blocks writes and preserves the original bytes for manual recovery.
- Release gate: review candidate. Automated tests exercise file persistence, simulated renderer restart/origin change, migration replay, write contention, storage quota, malformed JSON, restore, rollback and portable backup validation. Native Electron IPC, installed-app restart/update, historical-origin migration and cross-device recovery remain unverified. CLOUD BACKUP NOT IMPLEMENTED.

## Verification

| Status | Check |
| --- | --- |
| PASS | TypeScript lint, nine storage tests and all 29 license assertions. |
| PASS | Frontend Vite bundle with the runner config loader and a supplied config directory. Dependency junction produced font-resolution warnings, so this build is diagnostic. |
| FAIL | Standard npm build and standalone server bundle. esbuild was denied read access to a parent directory of the isolated Windows checkout. |
| NOT RUN | Electron packaging, installed-app upgrade or restart, real IPC and browser dialog cancellation, recovery on another device, cloud backup. |
