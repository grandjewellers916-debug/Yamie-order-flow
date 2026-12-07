# Yamie Care Desk — Adaptive Tablet Edition v1

This is a modified copy of the supplied 7 Dec 2026 UI snapshot, not a new Android native application. The original archive is unchanged.

## Changes
- Shell switches to persistent side navigation at 768 CSS px; icon rail at 768–1100 px; 200px sidebar at 1101–1365 px.
- Embedded Orders and Repairs enable desk mode at 680 CSS px regardless of pointer type. Narrow detail workspaces use a single visible detail panel; wider workspaces retain split detail views.
- Tablet-specific spacing, 48px targets for primary controls, larger inputs, burgundy/ivory palette, wider forms and horizontally scrollable module navigation.
- Grand Orders entry retains existing functionality with burgundy styling. Diamond controls receive touch sizing.
- Orders source and prebuilt HTML both updated, without retranspiling existing business logic. Repairs built HTML updated directly, consistent with original archive structure. The patch-repairs helper's media-query replacement is also updated; if regenerating Repairs, reapply the tablet CSS block from the supplied built file.
- API endpoints, pricing, permissions and data logic retained. No backend or authentication bypass added.

## Deployment
Use `web/` as the frontend publish directory in the existing deployment, retaining the original backend and deployment configuration. Test on a staging deployment first. The original `build.mjs` requires esbuild; install it in the original project environment before rebuilding Orders. A rebuild is not required to use the supplied prebuilt pages.

## Verification
Node syntax checks passed for the inline JavaScript in shell, Orders and Repairs. Chromium static layout checks (scripts removed and embedded desk classes simulated) passed at 390×844, 800×1280, 1024×600, 1280×800 and 1440×900: phone bottom navigation remains, tablet shell sidebar appears, and embedded modules occupy the available frame width. This is not an authenticated runtime test. Local browser navigation was blocked by the environment; backend, native Android wrapper, complete diamond assets and test data are not included. Actual workflows, rotation, touch and phone regression must be tested before production. Some tablet styles also apply to desktop module frames of comparable width by design.
