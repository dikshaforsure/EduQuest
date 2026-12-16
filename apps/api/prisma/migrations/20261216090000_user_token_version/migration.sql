-- Phase 3.3: session revocation. Every session cookie carries the version it was issued at;
-- signing out (or a password change) bumps it, which ends all of that user's sessions at once.
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
