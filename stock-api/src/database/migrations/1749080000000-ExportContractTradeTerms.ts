import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExportContractTradeTerms1749080000000
  implements MigrationInterface
{
  name = 'ExportContractTradeTerms1749080000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "export_contracts"
        ADD COLUMN IF NOT EXISTS "payment_terms" varchar(120),
        ADD COLUMN IF NOT EXISTS "loading_port" varchar(200)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "export_contracts"
        DROP COLUMN IF EXISTS "payment_terms",
        DROP COLUMN IF EXISTS "loading_port"
    `);
  }
}
