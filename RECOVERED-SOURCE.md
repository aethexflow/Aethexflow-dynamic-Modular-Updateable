# Selected archive recovery

Source: AethexFlow-R8.6-FINAL-AETHEX-NATIVE-TOOLS-PRIVACY-20260930.zip, modern/src/tools.ts and modern/src/image-utils.ts.
- Batch Image Studio adapts the existing batch compressor, adds bounded input, explicit per-file downloads, format validation and URL cleanup.
- Creator Recipes recovers seven prompt workflows, explicitly separating prompt preparation from actual AI execution.
- Both use the current static site's CSS and browser-only architecture, with entry points on /aethi/. No compiled app bundle, provider config, authentication or billing file was replaced.
- Other legacy modules are kept separate; offline engine/desktop source requires runtime configuration, AutoDub needs a compatibility and licensing review, old Netlify auth and billing must not replace current Worker auth.
- No tests or live deployment performed. No external credentials required for these two tools.
