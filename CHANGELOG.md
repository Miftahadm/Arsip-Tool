# Changelog

All notable changes to **ArsipTool** are automatically tracked alongside `VERSION_LOG.json`.

## [1.3.1] - 2026-11-30
### Changed
- **Brand Identity (`ArsipTool`)**: Updated the application name to **ArsipTool**, added a dedicated geometric 'A' folder-and-scanner emblem, and hardened Sentry DSN validation on client and server.

## [1.3.0] - 2026-11-30
### Added
- **Visual Overview Dashboard (`Dasbor`)**: Added an accessible landing dashboard in Indonesian explaining the application's purpose, 3-step archival workflow, live storage summary, and visual guide illustrations for Perspective Scan, OCR & PDF Search, Offline + Google Drive Sync, and Excel/PDF/APK WhatsApp sharing.

## [1.2.0] - 2026-11-30
### Added
- **Perspective Scanner**: Interactive 4-corner projective homography warp with Original, Magic Color, and Crisp B&W document enhancement filters.
- **Dual-Mode OCR**: Offline client-side OCR via `tesseract.js` (default before Google OAuth) and Online Cloud Vision OCR via server-side Gemini Vision (`gemini-4-hydrogen`).
- **Searchable PDF & Excel Export**: Export scans to PDF with embedded invisible searchable text layer (`jsPDF`) and structured Excel spreadsheets (`xlsx`).
- **In-Document & Archive Full-Text Search**: Live search across all archived documents plus in-viewer text match highlighting and match navigation.
- **Google Drive AppData Safe Sync**: Pre-sync local snapshot backup (`local_backups`), connection verification (`verifyDriveConnection`), explicit confirmation modal for mutations, and conflict-safe merge.
- **Admin UI/UX Console**: Server-authenticated admin panel for dynamic app name, tagline, accent color, announcement banner, and custom logo asset management (`system_settings`).
- **Monitoring & CI/CD**: Sentry error tracking, Telegram Bot alerts on mass sync failure or >3 failed admin logins, GitHub Releases APK feed, WhatsApp APK share link, and GitHub Actions workflow (`npx cap build android`).
- **Automated Testing**: Jest unit/integration tests and Playwright E2E suite.
