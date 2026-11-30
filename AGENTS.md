# Zote

Read PRODUCT.md, DESIGN.md, and ITERATIONS.md before editing. Preserve user notebooks and unrelated changes. Use an isolated test notebook. Start with command-line checks and one staged build. If native UI verification is necessary, reuse a single isolated test instance and close it when checks finish. Keep UI attempts bounded. Verify the installed bundle version separately from the staged build.

For every completed change, update ITERATIONS.md in the same commit. Record the requested behaviour, implementation decisions, verification, and anything still blocked. For releases, also update CHANGELOG.md and Info.plist. Check modified JavaScript, the Python worker, and the native build as applicable.

Zain has authorized pushing completed Zote changes to `za522/zote` by default. Commit the source and iteration entry together and push to that repository. Verify the remote commit. If publication is blocked, retain the local commit and report the exact blocker. The Git repository covers this Zote directory. Keep live notebooks, exports, compiled bundles, credentials, and the parent Career Tracker workspace out of it.

For local releases, publish the signed build at `local-build/Zote.app` inside this checkout. Verify the signed candidate before replacing an existing build. The user can link their normal Zote launcher to this writable build once with `link-local-build.sh`. Leave the running app and its notebooks alone during build and verification.
