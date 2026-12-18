import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: composite index for "my bookings, filtered by status"
 * (issue #1939).
 *
 * `BookingsService` filters by `booking.guestId` and optionally
 * `booking.status`. The table only had single-column indexes on each. The
 * user column is `guest_id` (the issue calls it `user_id`); it comes first so
 * the index also serves lookups by guest alone.
 *
 * The properties (location, price) patterns in the same issue are already
 * indexed by earlier migrations.
 */
export class AddBookingsGuestStatusIndex1931800000000 implements MigrationInterface {
  name = 'AddBookingsGuestStatusIndex1931800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_bookings_guest_id_status"
      ON "bookings" ("guest_id", "status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_bookings_guest_id_status"`,
    );
  }
}
