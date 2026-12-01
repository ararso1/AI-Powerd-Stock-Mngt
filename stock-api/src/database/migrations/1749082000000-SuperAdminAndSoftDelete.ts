import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Seeds Super Admin (all permissions including data.hard_delete) and adds
 * deleted_at for entities that previously hard-deleted for every role.
 */
export class SuperAdminAndSoftDelete1749082000000
  implements MigrationInterface
{
  name = 'SuperAdminAndSoftDelete1749082000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "expenses"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "stock_levels"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_expenses_deleted_at"
        ON "expenses" ("deleted_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_stock_levels_deleted_at"
        ON "stock_levels" ("deleted_at")
    `);

    await queryRunner.query(`
      INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
      SELECT gen_random_uuid(), 'data.hard_delete', 'Permanently delete records (Super Admin)', 'system', NOW(), NOW()
      WHERE NOT EXISTS (
        SELECT 1 FROM "permissions" WHERE "code" = 'data.hard_delete'
      )
    `);

    await queryRunner.query(`
      INSERT INTO "roles" ("id", "name", "description", "is_system", "created_at", "updated_at")
      SELECT gen_random_uuid(), 'Super Admin', 'System role: Super Admin', true, NOW(), NOW()
      WHERE NOT EXISTS (
        SELECT 1 FROM "roles" WHERE "name" = 'Super Admin'
      )
    `);

    // Link every permission to Super Admin (including data.hard_delete).
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r.id, p.id
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r.name = 'Super Admin'
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp.role_id = r.id AND rp.permission_id = p.id
        )
    `);

    // Ensure Admin keeps all permissions except hard delete.
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r.id, p.id
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r.name = 'Admin'
        AND p.code <> 'data.hard_delete'
        AND NOT EXISTS (
          SELECT 1 FROM "role_permissions" rp
          WHERE rp.role_id = r.id AND rp.permission_id = p.id
        )
    `);

    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      USING "roles" r, "permissions" p
      WHERE rp.role_id = r.id
        AND rp.permission_id = p.id
        AND r.name = 'Admin'
        AND p.code = 'data.hard_delete'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      USING "roles" r
      WHERE rp.role_id = r.id AND r.name = 'Super Admin'
    `);
    await queryRunner.query(`
      DELETE FROM "roles" WHERE "name" = 'Super Admin'
    `);
    await queryRunner.query(`
      DELETE FROM "permissions" WHERE "code" = 'data.hard_delete'
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_stock_levels_deleted_at"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_expenses_deleted_at"
    `);
    await queryRunner.query(`
      ALTER TABLE "stock_levels" DROP COLUMN IF EXISTS "deleted_at"
    `);
    await queryRunner.query(`
      ALTER TABLE "expenses" DROP COLUMN IF EXISTS "deleted_at"
    `);
  }
}
