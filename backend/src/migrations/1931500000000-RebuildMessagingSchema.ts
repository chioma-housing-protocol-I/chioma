import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Rebuilds in-app messaging on UUID user references.
 *
 * The legacy tables (`chat_room`, `participant`, `message`, `message_read`)
 * stored user ids in INTEGER columns while `users.id` is a UUID. The service
 * filled them with `parseInt(uuid)`, so any two users whose ids share leading
 * digits collapsed into one participant (and ids starting with a letter became
 * NaN). Those rows cannot be mapped back to real users.
 *
 * This migration is additive: it creates fresh `chat_*` tables with real
 * foreign keys to `users` and leaves the legacy tables untouched, so their
 * contents remain available for forensics and can be dropped in a later,
 * deliberate migration.
 */
export class RebuildMessagingSchema1931500000000 implements MigrationInterface {
  name = 'RebuildMessagingSchema1931500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE "chat_rooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" varchar(255),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_rooms" PRIMARY KEY ("id")
      )`);

    await queryRunner.query(`
      CREATE TABLE "chat_participants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "room_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_participants" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_participants_room" FOREIGN KEY ("room_id")
          REFERENCES "chat_rooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_participants_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_chat_participants_room_user" ON "chat_participants" ("room_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_participants_user" ON "chat_participants" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "chat_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "room_id" uuid NOT NULL,
        "sender_id" uuid,
        "content" text NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_messages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_messages_room" FOREIGN KEY ("room_id")
          REFERENCES "chat_rooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_messages_sender" FOREIGN KEY ("sender_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_messages_room_created" ON "chat_messages" ("room_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "chat_message_reads" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "room_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "read_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_chat_message_reads" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_message_reads_room" FOREIGN KEY ("room_id")
          REFERENCES "chat_rooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_message_reads_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_chat_message_reads_room_user" ON "chat_message_reads" ("room_id", "user_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_message_reads"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_messages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_participants"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_rooms"`);
  }
}
