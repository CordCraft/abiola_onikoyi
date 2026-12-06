import "server-only";
import { prisma } from "@/lib/prisma";

// Tables for the NASENI Xceler8 mentor group. The WhatsApp side runs on Nik Clean's
// Railway service (CordCraft/reply-guard, src/mentor), which writes messages, reviews
// and drafts here; this dashboard approves drafts by adding rows to Xceler8Outbox.
// Both sides run this exact list (keep it identical to src/mentor/ddl.js there) and it
// matches the Xceler8* models in prisma/schema.prisma.
const DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS "Xceler8Kv" (
    "key" TEXT NOT NULL,
    "value" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Xceler8Kv_pkey" PRIMARY KEY ("key")
  )`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Person" (
    "jid" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'unassigned',
    "startupId" TEXT,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Xceler8Person_pkey" PRIMARY KEY ("jid")
  )`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Message" (
    "id" SERIAL NOT NULL,
    "waId" TEXT,
    "jid" TEXT NOT NULL,
    "name" TEXT,
    "text" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "day" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "rawKey" TEXT,
    CONSTRAINT "Xceler8Message_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Xceler8Message_waId_key" ON "Xceler8Message"("waId")`,
  `CREATE INDEX IF NOT EXISTS "Xceler8Message_day_slot_jid_idx" ON "Xceler8Message"("day", "slot", "jid")`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Prompt" (
    "day" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'queued',
    CONSTRAINT "Xceler8Prompt_pkey" PRIMARY KEY ("day", "slot")
  )`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Review" (
    "id" SERIAL NOT NULL,
    "jid" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "msgHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT,
    "items" TEXT,
    "planStatus" TEXT,
    "dropped" TEXT,
    "error" TEXT,
    CONSTRAINT "Xceler8Review_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "Xceler8Review_jid_day_slot_idx" ON "Xceler8Review"("jid", "day", "slot")`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Draft" (
    "id" SERIAL NOT NULL,
    "reviewId" INTEGER,
    "jid" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "facts" TEXT,
    "problems" TEXT,
    "status" TEXT NOT NULL,
    "quoteMsgId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalText" TEXT,
    "postedAt" TIMESTAMP(3),
    CONSTRAINT "Xceler8Draft_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "Xceler8Draft_status_idx" ON "Xceler8Draft"("status")`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Goal" (
    "id" SERIAL NOT NULL,
    "startupId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "due" TEXT,
    "source" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Xceler8Goal_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "Xceler8Outbox" (
    "id" SERIAL NOT NULL,
    "text" TEXT NOT NULL,
    "mentions" TEXT,
    "toJid" TEXT,
    "quotedMsgId" INTEGER,
    "draftId" INTEGER,
    "promptKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    CONSTRAINT "Xceler8Outbox_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "Xceler8Kv" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Person" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Message" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Prompt" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Review" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Draft" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Goal" ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE "Xceler8Outbox" ENABLE ROW LEVEL SECURITY`,
];

let ensured: Promise<void> | null = null;

export function ensureXceler8Tables(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      for (const stmt of DDL) await prisma.$executeRawUnsafe(stmt);
    })().catch((err) => {
      ensured = null;
      throw err;
    });
  }
  return ensured;
}
