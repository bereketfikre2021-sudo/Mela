# Project Rules & Engineering Guidelines

You are working on a React + Tailwind CSS daily sales and cashbook PWA for small business owners. Accuracy, stability, and preserving existing features are top priorities. Follow these rules strictly on every task:

## 1. Never Break Existing Features
- Before editing any file, inspect how existing features (sales recording, cashbook totals, reports, offline sync, and authentication) depend on it.
- Only modify code directly related to the requested feature. Do not refactor, rename, or delete working code unless explicitly asked.

## 2. Keep Code Modular & Separated
- Keep components small and focused on one responsibility.
- Never mix financial math, database queries, and UI layout in the same file.
- Keep calculations in `src/utils/`, data/API logic in `src/services/` or custom hooks (`src/hooks/`), and UI in `src/components/`.

## 3. Protect Financial & Data Integrity
- Double-check all cashbook, balance, tax, and daily total calculations for edge cases (zero values, decimals, empty states, date filters).
- Never change existing database schemas, local storage keys, or API payload shapes without maintaining backward compatibility.

## 4. Maintain Mobile & iOS PWA Compatibility
- Always test layouts mentally for iPhone Safari: use `100dvh` instead of `100vh`, keep input font sizes at least `16px` on mobile, and respect `safe-area-inset` padding.

## 5. Plan Before Coding & Verify Afterward
- For any multi-file change, briefly list which files you will touch and confirm no existing flows will break before writing code.
- After making changes, verify there are no TypeScript/build errors, broken imports, or regressions in existing pages.
