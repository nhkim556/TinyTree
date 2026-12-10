# TinyTree Pre-Briefing Edge-Case & QA Checklist

Every feature batch MUST pass `pnpm verify` AND this 7-point real-world edge-case audit (ideally reviewed by an independent QA subagent) before presenting a pre-build briefing to the user.

## 1. Network & Offline Resilience
- [ ] App launches cleanly with zero network connectivity (no crash, no error dialog).
- [ ] Offline state stops unnecessary tight retry loops (exponential backoff + pause when `!navigator.onLine`).
- [ ] Reconnecting (`online` event) automatically resumes WebSocket sync and calendar sync.
- [ ] Server timeouts / 404 / 500 responses fail softly into inline user-friendly Korean messages.

## 2. OS Lifecycle, First Launch & Upgrades
- [ ] First-run defaults match desktop companion expectations (e.g., auto-launch enabled once on packaged install, toggleable anytime).
- [ ] Upgrading over a previous version preserves existing schedules, mailbox profile/letters, and settings.
- [ ] Corrupt or partial JSON files in `userData` safely fall back to sanitized defaults without crashing.

## 3. Window Bounds, Layout & Multi-Monitor
- [ ] All popovers fit inside `400×640` overlay without top/side clipping (`max-height` + internal scroll verified).
- [ ] No awkward Korean line-wrapping on compact pills/buttons (`white-space: nowrap` where needed).
- [ ] Hovering from the canvas to floating controls does not prematurely hide controls.
- [ ] Works across dual monitors and recovers gracefully if a saved monitor is disconnected.

## 4. Non-Developer Korean UX Copy
- [ ] No raw developer jargon, cryptic abbreviations (e.g., avoid `25/5분`; use `25분 집중 / 휴식 5분`), or internal server URLs exposed to end users.
- [ ] Destructive/confirm buttons have clear visual hierarchy so users don't misclick.

## 5. Silent Office / Study Etiquette & Privacy
- [ ] 100% silent — zero sound effects or OS notification chimes.
- [ ] Do-Not-Disturb / meeting mode (`Ctrl+Shift+D`) suppresses banners, fireworks, wellness nudges, and teaser pills cleanly.
- [ ] 1-click collapse (`🙈` → `열기`) and global hide/show (`Ctrl+Shift+T`) work reliably.

## 6. Long-Term Data Growth & Date Rollover
- [ ] Crossing midnight resets daily recurring schedules (`acknowledgedDay`) and daily Pomodoro stats cleanly.
- [ ] Lists with many items (letters, schedules, todos, friends) stay bounded, filterable/archivable, and scrollable.

## 7. Packaging, OS Security & Release Gates
- [ ] Never run `git push`, `git tag`, or CI release without explicit `"빌드해"` approval from the user.
- [ ] Proactively disclose OS security constraints (Windows SmartScreen / Smart App Control, macOS Gatekeeper) and support both macOS `arm64` + `x64`.
- [ ] Any edge case caught by the user or QA is promoted into an automated test in `pnpm verify`.
