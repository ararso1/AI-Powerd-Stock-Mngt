import { MigrationInterface, QueryRunner } from 'typeorm';

export class PurchaseSupplierWht1749081000000 implements MigrationInterface {
  name = 'PurchaseSupplierWht1749081000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "purchases"
        ADD COLUMN IF NOT EXISTS "wht_rate" numeric(5,4) NOT NULL DEFAULT 0.03,
        ADD COLUMN IF NOT EXISTS "wht_amount" numeric(14,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "net_payable" numeric(14,2) NOT NULL DEFAULT 0
    `);

    await queryRunner.query(`
      UPDATE "purchases"
      SET
        "wht_rate" = 0.03,
        "wht_amount" = ROUND(("total"::numeric) * 0.03, 2),
        "net_payable" = ROUND(("total"::numeric) - ROUND(("total"::numeric) * 0.03, 2), 2)
    `);

    // Align open supplier payables to net (cash owed after WHT).
    await queryRunner.query(`
      UPDATE "supplier_credits" sc
      SET
        "amount" = p."net_payable",
        "balance" = GREATEST(0, p."net_payable"::numeric - sc."paid_amount"::numeric),
        "status" = (
          CASE
            WHEN p."net_payable"::numeric - sc."paid_amount"::numeric <= 0.009 THEN 'PAID'
            WHEN sc."paid_amount"::numeric > 0 THEN 'PARTIAL'
            ELSE 'OPEN'
          END
        )::supplier_credits_status_enum
      FROM "purchases" p
      WHERE sc."purchase_id" = p."id"
        AND sc."status"::text IN ('OPEN', 'PARTIAL')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "purchases"
        DROP COLUMN IF EXISTS "net_payable",
        DROP COLUMN IF EXISTS "wht_amount",
        DROP COLUMN IF EXISTS "wht_rate"
    `);
  }
}
