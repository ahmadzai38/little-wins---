# The Vercel deployment built but could not connect to PostgreSQL

**Observed:** 2026-12-09 · **Deployed commit:** `4a0ce35` · **Spec:** [Deploy](../specs/deploy.md)

## Report

Vercel marked the first production deployment Ready after the SQL migrations
completed. `/api/health` returned 503 with `db: "error"`, and login requests
failed on instances that could not initialize Prisma.

## Expected vs actual

The app should report `db: "ok"` when its production runtime can query the
database. Successful build and migration steps did not prove that the web
function could run a query.

## Root cause

The generated Prisma Client depended on a platform-specific query engine.
The deployed function could not locate the `rhel-openssl-3.0.x` engine it needed.
The separate SQL migration runner connects through `pg`, so it succeeded even
though the web function could not initialize its client.

## The fix

Generate the native-binary-free Prisma Client and keep using the existing driver
adapters. Generate into a fresh path so cached JavaScript from the previous
generator cannot shadow the generated TypeScript. Next.js traces the query
compiler through its module imports.

## Why our defenses missed it

CI ran queries against a workspace with its generated files available. The first
Vercel deployment built successfully, but no runtime probe had verified the
deployed package before we checked its public URL.

## What changed beyond the fix

The local production build passed a read-only PostgreSQL health query and
served the login and session routes. The photo test fixture now serializes the
same multipart payload before constructing a request, so rejecting a large
request in the test cannot interrupt Node's in-process FormData encoder.
