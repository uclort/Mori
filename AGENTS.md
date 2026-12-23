# Mori (uclort/Mori) Project Rules

## Branch Policy

- Default & working branch: **`custom/features`** (native Swift iOS app, bilingual README, and Releases).
- **`main` branch must remain untouched** (tracks upstream `coflyn/Mori`).

## Versioning & Release Naming

- **Version sync**: Keep the app version (`MARKETING_VERSION` in `ios/project.yml` and `version` in `package.json`) identical to upstream `coflyn/Mori` (e.g. `4.9.0`).
- **Release-only name**: **`Mori-Swift`** is used **only** for GitHub Release titles, tags, and IPA artifact filenames. Do **not** rename the installed app (`Mori`), Xcode target (`Mori`), Bundle ID (`com.mori.downloader`), or URL scheme (`mori://`).
- **Tag format**: `v<version>-swift` (e.g. `v4.9.0-swift`). Do not add `.1` by default; only append `.2`, `.3`, etc. (`v4.9.0-swift.2`) if a hotfix release is needed under the same upstream version.
- **Release title**: `Mori-Swift <tag>` (e.g. `Mori-Swift v4.9.0-swift`).
- **IPA artifact**: `Mori-Swift-v<version>-iOS-Unsigned.ipa` (built with `bash ios/build-ipa.sh`).
- **Release base**: Every Release is created from `custom/features`.
- **Release notes**: Write every GitHub Release description in bilingual format — **Simplified Chinese first (`### 更新内容`), followed by English (`### What's Changed`)**, separated by `---`. Include only actual release changes; omit repeated version headings, repository introductions, and generic installation instructions.

## Documentation

- Maintain bilingual README files based on `custom/features` (Simplified Chinese primary):
  - `README.md` (default, Simplified Chinese)
  - `README.en.md` (English)
- Keep top-of-file language switcher links (`简体中文 · English`) and version / scraper core badges in sync across both files.

## Upstream Core Sync & XcodeGen

- Sync `public/js/scrapers/bundle.js`, `public/js/scrapers/bundle.js.sig`, and `public/scrapers-version.json` from `upstream/main`, and update `ios/Mori/Engine/EngineStore.swift` fallback version and `ios/Mori/Engine/EngineHost.js` as needed.
- Whenever `ios/project.yml` changes, regenerate the Xcode project with `cd ios && xcodegen generate --quiet`.
