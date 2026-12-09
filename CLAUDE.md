# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm install          # Install all dependencies (root)
pnpm dev              # Start both frontend and backend in parallel
pnpm seed             # Interactive CLI to create initial admin user

# Individual packages
pnpm --filter backend dev     # Backend only (tsx watch, port 3001)
pnpm --filter frontend dev    # Frontend only (Next.js, port 3000)
pnpm --filter backend build   # Compile backend TypeScript
pnpm --filter frontend build  # Build frontend for production
pnpm --filter frontend lint   # ESLint
```

No test framework is configured.

## Architecture

**Monorepo** managed by pnpm workspaces with two packages:

- **`packages/backend`** — Express 4 API server with Sequelize ORM, SQLite, Passport.js auth (local + Google OAuth), session-based authentication
- **`packages/frontend`** — Next.js 16 (App Router) with React 19, Tailwind CSS v4, shadcn/ui components

### Environment variables

Single `.env` at project root, loaded by both packages via `dotenv` with `path.resolve(__dirname, ...)`. Key vars: `PORT` (backend, default 3001), `WEBSITE_URL` (frontend URL for CORS/redirects), `API_URL` (backend URL for frontend API calls), `FRONTEND_PORT` (frontend dev port).

### Frontend-backend communication

Frontend uses a fetch wrapper (`src/lib/api.ts`) that always sends `credentials: "include"` for cookie-based sessions. Backend CORS is configured to allow the frontend origin with credentials. All API responses use `{ message: string }` format for errors.

### Authentication flow

- **AuthContext** (`src/context/auth-context.tsx`) wraps the app, provides `useAuth()` hook with `user`, `loading`, `login()`, `logout()`, `refreshUser()`
- Route protection via `useRequireAuth(permission?)` hook — redirects to `/login` or `/` based on auth/permission state
- Backend uses Passport with local (email/password + bcrypt) and Google OAuth2 strategies
- Sessions stored via express-session (24h cookie named `misc.sid`, host-only on the API host — no Domain attribute, so other *.dulare.com sites never receive it). The session stores `{id, v}`; `deserializeUser` rejects inactive users and a `v` different from `User.session_version`. Bump `session_version` to log a user out everywhere (done on password reset and admin-set password)
- Password reset links expire after 5 minutes (`reset_expires_at`), are single-use, and an unparsable expiry counts as expired

### Data models (Sequelize)

- **User** — email, bcrypt password (optional for OAuth), is_active, activation_hash, reset_hash
- **Permission** / **UserPermission** — many-to-many permission system. Codes in `src/lib/permissions.ts`: `admin`, `user` (marker on every account; login is gated only by `is_active`), and areas `files`, `blood_pressure`, `music`. `hasPermission(code)` = exact (admin pages); `hasAreaAccess(area)` = area or admin.
- **Ownership** — `B2Files`, `BloodPressures`, `Music` have `userId` (author). Use `src/lib/ownership.ts`: `listScope(req)` (own records; admin may pass `?userId=<id>|all`), `ownerForCreate(req)` (admin may create for another user), `canManage(req, record)` (owner or admin; answer 404 otherwise). Never trust a `userId` from the client without these helpers.
- **FeatureFlag** — single-row table toggling `registrationActive` and `forgotPasswordActive`

Associations defined in `packages/backend/src/models/index.ts`. On startup the backend first runs pending migrations from `packages/backend/migrations/` (own runner in `src/lib/migrate.ts`, tracked in `SequelizeMeta`, sequelize-cli compatible), then `sequelize.sync()` creates any missing tables. `sync()` never alters existing tables, so schema changes to existing tables need a migration (make it idempotent and skip when the table doesn't exist yet - fresh DBs get it from `sync()`).

- **Music** sheets are addressed in URLs by `uuid` (random 16-char alphanumeric), not `id`. Legacy numeric IDs ≤ 32 still resolve on `GET /music/:key` and the frontend redirects to the uuid URL; higher IDs return 404.
- **MusicView** — one row per music view-page display (`POST /music/:uuid/view` from the view page); `source` is `app` or `caddy` (imported from proxy logs). Bot user agents (`src/lib/bot.ts`) are not recorded. The list endpoint returns `views30` / `viewsTotal` per sheet.
- **LoginLog** — every login attempt (password and Google, success or failure, reason, IP, user agent) via `logLoginAttempt()` in `src/lib/login-log.ts`. No UI.
- Log tables (`MusicViews`, `B2FileDownloads`, `LoginLogs`) have no FK constraints on purpose: logs survive deletion of the sheet / file / user. Associations use `constraints: false`.
- **MusicHistory** — snapshot of a sheet's previous version written in the same transaction before each update and on delete (`action` = `update`/`delete`, `changedByUserId`). No FK to Music so deleted sheets can be restored with the same id/uuid by SQL. No UI.
- Client IPs come from `getClientIp()` (`src/lib/client-ip.ts`): `Cf-Connecting-Ip`, falling back to the socket address. Don't use `X-Forwarded-For`/`req.ip` — behind Cloudflare → Caddy they only hold Cloudflare/Docker addresses.

### Frontend patterns

- All interactive pages are `"use client"` components
- `@/*` path alias maps to `./src/*`
- shadcn/ui components live in `src/components/ui/`, configured via `components.json`
- Admin pages (`/admin/*`) require `"admin"` permission; area pages call `useRequireAuth(AREAS.X)` (admin passes). Nav/UI checks use `canAccess()` from `src/lib/permissions.ts` — they are cosmetic, the backend enforces access
- Admin owner dropdown on list pages: `useOwnerFilter()` + `<OwnerFilter>` (synced to `?userId=`)
- Emails are stored lowercase and matched case-insensitively (`src/lib/email-address.ts` in backend); users cannot change their own email (Google login matches by email)
- `next.config.ts` exposes `API_URL` to client code via Next.js `env` config

### Backend patterns

- Entry point: `src/index.ts` — loads env, syncs DB, seeds defaults, starts server
- Routes: `src/routes/auth.ts` (public + authenticated), `src/routes/users.ts` and `src/routes/feature-flags.ts` (admin-only, guarded by `isAuthenticated` + `hasPermission("admin")`)
- Email: Nodemailer with SMTP config from env (default localhost:1025 for maildev)
