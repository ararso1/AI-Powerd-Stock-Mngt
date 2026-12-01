import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { getAppCurrency } from '../common/utils/currency.util';
import { applyDateRangeToQb } from '../common/utils/query.util';
import {
  CoffeeForm,
  CreditStatus,
  DocumentStatus,
  ExportContractStatus,
  LocationType,
  LotStatus,
  ProcessRunStatus,
  PurchaseType,
  SaleChannel,
} from '../common/enums';
import { BanksService } from '../banks/banks.service';
import { BankAccount } from '../database/entities/bank-account.entity';
import { CollectionTicket } from '../database/entities/collection-ticket.entity';
import { CustomerCredit } from '../database/entities/customer-credit.entity';
import { Expense } from '../database/entities/expense.entity';
import {
  ExportContract,
  ExportDocCheckItem,
} from '../database/entities/export-contract.entity';
import { Location } from '../database/entities/location.entity';
import { Lot } from '../database/entities/lot.entity';
import { Notification } from '../database/entities/notification.entity';
import { ProcessRun } from '../database/entities/process-run.entity';
import { ProcessTemplate } from '../database/entities/process-template.entity';
import { Purchase } from '../database/entities/purchase.entity';
import { Sale } from '../database/entities/sale.entity';
import { SaleLine } from '../database/entities/sale-line.entity';
import { StockLevel } from '../database/entities/stock-level.entity';
import { Supplier } from '../database/entities/supplier.entity';
import { SupplierCredit } from '../database/entities/supplier-credit.entity';
import { User } from '../database/entities/user.entity';
import { UserLocation } from '../database/entities/user-location.entity';
import { MarketPricesService } from '../market-prices/market-prices.service';
import {
  currentProcessStage,
  kgAtCurrentStage,
} from '../process-runs/process-summary';
import {
  DashboardAccess,
  canViewFinance,
  hasPerm,
  inScopedLocations,
  scopeMeta,
} from './dashboard-access';

type Recommendation = {
  id: string;
  severity: 'info' | 'warn' | 'critical';
  code: string;
  title: string;
  detail: string;
  href: string;
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly config: ConfigService,
    private readonly banksService: BanksService,
    private readonly marketPrices: MarketPricesService,
    @InjectRepository(StockLevel)
    private readonly stockRepo: Repository<StockLevel>,
    @InjectRepository(Location)
    private readonly locationRepo: Repository<Location>,
    @InjectRepository(Sale)
    private readonly saleRepo: Repository<Sale>,
    @InjectRepository(Purchase)
    private readonly purchaseRepo: Repository<Purchase>,
    @InjectRepository(SaleLine)
    private readonly saleLineRepo: Repository<SaleLine>,
    @InjectRepository(BankAccount)
    private readonly bankRepo: Repository<BankAccount>,
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @InjectRepository(CollectionTicket)
    private readonly collectionRepo: Repository<CollectionTicket>,
    @InjectRepository(Lot)
    private readonly lotRepo: Repository<Lot>,
    @InjectRepository(ProcessRun)
    private readonly processRunRepo: Repository<ProcessRun>,
    @InjectRepository(ExportContract)
    private readonly exportRepo: Repository<ExportContract>,
    @InjectRepository(CustomerCredit)
    private readonly customerCreditRepo: Repository<CustomerCredit>,
    @InjectRepository(SupplierCredit)
    private readonly supplierCreditRepo: Repository<SupplierCredit>,
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserLocation)
    private readonly userLocationRepo: Repository<UserLocation>,
  ) {}

  async resolveAccess(userId: string): Promise<DashboardAccess> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: { role: { permissions: true } },
    });
    const locationRows = await this.userLocationRepo.find({
      where: { userId },
    });
    return {
      userId,
      roleName: user?.role?.name ?? null,
      locationIds:
        locationRows.length > 0
          ? locationRows.map((r) => r.locationId)
          : null,
      permissions: new Set(
        (user?.role?.permissions ?? []).map((p) => p.code),
      ),
    };
  }

  /**
   * Local market only: purchase → inventory → cleaning → roast & ground → sales store → sales.
   * Export purchases, export sales, and export contracts are excluded.
   */
  async getLocalOverview(from?: string, to?: string, userId?: string) {
    const access = userId
      ? await this.resolveAccess(userId)
      : this.unrestrictedAccess();
    const data = await this.buildLocalMarket(from, to, access);
    return {
      ...this.redactLocalByPermissions(data, access),
      access: scopeMeta(access),
    };
  }

  /**
   * Export coffee command center: purchase → process → packaging → export store → ship.
   */
  async getExportOverview(from?: string, to?: string, userId?: string) {
    const access = userId
      ? await this.resolveAccess(userId)
      : this.unrestrictedAccess();
    const overview = await this.getOverview(from, to, userId);
    const fromIso = overview.period?.from ?? from ?? undefined;
    const toIso = overview.period?.to ?? to ?? undefined;
    const market = await this.buildExportMarket(fromIso, toIso, access);
    const pipeline = await this.buildExportPipeline();

    const exportCodes = new Set([
      'SHIP_WINDOW',
      'MISSING_DOCS',
      'ALLOCATE_TO_CONTRACT',
      'MOISTURE_RISK',
    ]);
    const recommendations = (overview.recommendations ?? []).filter((r) =>
      exportCodes.has(r.code),
    );

    const raw = {
      channel: 'EXPORT' as const,
      currency: overview.currency,
      asOf: overview.asOf,
      period: overview.period,
      flow: market.flow,
      activity: market.activity,
      readiness: market.readiness,
      charts: market.charts,
      finance: market.finance,
      contracts: overview.contracts,
      pipeline,
      commercial: {
        exportRevenue: market.finance.revenue,
        customerCreditOutstanding: market.customerCredit,
        totalLiquidity:
          overview.commercial?.totalLiquidity ??
          overview.financialOverview.totalLiquidity ??
          overview.financialOverview.totalBankBalance,
        outstandingExportPayments: market.outstandingPayments,
        supplierCredit: market.supplierCredit,
      },
      financialOverview: overview.financialOverview,
      recommendations: recommendations.slice(0, 12),
      executiveInsights: market.insights,
      links: {
        greenLots: '/lots?form=GREEN',
        exportStore: '/exports',
        openContracts: '/exports',
        processRuns: '/process-runs?workflow=EXPORT',
        purchases: '/purchases?purchaseType=EXPORT',
        notifications: overview.links?.notifications,
        reports: overview.links?.reports,
        profitLoss: overview.links?.profitLoss,
        insights: overview.links?.insights,
        credits: overview.links?.credits,
      },
    };
    return {
      ...this.redactExportByPermissions(raw, access),
      access: scopeMeta(access),
    };
  }

  private unrestrictedAccess(): DashboardAccess {
    return {
      userId: '',
      roleName: 'Super Admin',
      locationIds: null,
      permissions: new Set([
        'inventory.read',
        'purchase.read',
        'sales.read',
        'process.read',
        'export.read',
        'bank.read',
        'credit.read',
        'profit_loss.read',
        'data.hard_delete',
        'reports.read',
        'lot.read',
        'dashboard.read',
      ]),
    };
  }

  private async buildExportMarket(
    from?: string,
    to?: string,
    access?: DashboardAccess,
  ) {
    const locationIds = access?.locationIds ?? null;
    const [
      pnl,
      exportLotIds,
      localLotIds,
      stocksRaw,
      runsRaw,
      purchaseTotals,
      purchaseKg,
      saleLines,
      customerCredit,
      supplierCredit,
      contracts,
      exportLotsRaw,
    ] = await Promise.all([
      this.computeProfitSummary(from, to, SaleChannel.EXPORT, locationIds),
      this.purchaseLotIds(PurchaseType.EXPORT, locationIds),
      this.purchaseLotIds(PurchaseType.LOCAL, locationIds),
      this.stockRepo.find({
        relations: { item: true, lot: true, location: true },
      }),
      this.processRunRepo.find({ where: { workflow: PurchaseType.EXPORT } }),
      this.typedPurchaseTotals(PurchaseType.EXPORT, from, to, locationIds),
      this.typedPurchaseKg(PurchaseType.EXPORT, from, to, locationIds),
      this.channelSaleLines(SaleChannel.EXPORT, from, to, locationIds),
      this.channelCustomerCredit(SaleChannel.EXPORT, locationIds),
      this.typedSupplierCredit(PurchaseType.EXPORT, locationIds),
      this.exportRepo.find({
        relations: { allocations: true },
      }),
      this.lotRepo.find({
        where: { processMethod: 'Export store' },
        relations: { location: true },
      }),
    ]);

    const stocks = inScopedLocations(stocksRaw, locationIds);
    const runs = inScopedLocations(runsRaw, locationIds);
    const exportLots = inScopedLocations(exportLotsRaw, locationIds);

    let inventoryKg = 0;
    let inventoryValue = 0;
    const gradeMap = new Map<string, number>();

    for (const stock of stocks) {
      const lotId = stock.lotId;
      if (!lotId || !exportLotIds.has(lotId) || localLotIds.has(lotId)) continue;
      const qty = num(stock.quantity);
      if (qty <= 0) continue;
      const method = stock.lot?.processMethod ?? null;
      const form = stock.lot?.form ?? null;
      if (method === 'Export store' || method === 'Packaging') continue;
      if (
        method === 'Export processing' ||
        method === 'Cleaning' ||
        method === 'Export remainder'
      ) {
        continue;
      }
      if (
        form &&
        form !== CoffeeForm.GREEN &&
        form !== CoffeeForm.PARCHMENT &&
        form !== CoffeeForm.CHERRY
      ) {
        continue;
      }
      inventoryKg += qty;
      inventoryValue += qty * num(stock.purchasePrice);
      const grade = stock.lot?.grade?.trim() || 'Ungraded';
      gradeMap.set(grade, (gradeMap.get(grade) ?? 0) + qty);
    }

    const openStatuses = new Set<ProcessRunStatus>([
      ProcessRunStatus.IN_PROGRESS,
      ProcessRunStatus.QC_HOLD,
      ProcessRunStatus.READY,
    ]);
    let processingStartedKg = 0;
    let cleaningKg = 0;
    let packagingKg = 0;
    let openRuns = 0;
    let completedRuns = 0;
    let cleaningInputKg = 0;
    let cleaningOutputKg = 0;
    let cleaningLossKg = 0;
    let highLossRuns = 0;
    let packagedKgPeriod = 0;
    let rejectKg = 0;

    for (const run of runs) {
      if (openStatuses.has(run.status)) {
        openRuns += 1;
        const stage = currentProcessStage(run);
        const kgNow = kgAtCurrentStage(run);
        if (stage === 'Processing Started') processingStartedKg += kgNow;
        else if (stage === 'Cleaning') cleaningKg += kgNow;
        else if (
          String(stage) === 'Packaging' ||
          String(stage) === 'Packaging & Export Store'
        ) {
          packagingKg += kgNow;
        }
      }
      if (run.status === ProcessRunStatus.COMPLETED) completedRuns += 1;
      rejectKg += num(run.quantityReject);
      for (const result of run.stageResults ?? []) {
        if (!inPeriod(result.completedAt, from, to)) continue;
        if (result.stage === 'Cleaning') {
          cleaningInputKg += num(result.inputQty);
          cleaningOutputKg += num(result.outputQty);
          cleaningLossKg += num(result.removedQty);
          if (result.warnings?.includes('HIGH_LOSS')) highLossRuns += 1;
        }
        if (
          String(result.stage) === 'Packaging' ||
          String(result.stage) === 'Export Store' ||
          String(result.stage) === 'Packaging & Export Store'
        ) {
          packagedKgPeriod += num(
            (result as { packagedKg?: string }).packagedKg ?? result.outputQty,
          );
        }
      }
    }

    const runByOutputLot = new Map<string, ProcessRun>();
    for (const run of runs) {
      if (run.outputLotId) runByOutputLot.set(run.outputLotId, run);
      for (const result of run.stageResults ?? []) {
        if (result.outputLotId) runByOutputLot.set(result.outputLotId, run);
      }
    }

    let exportStoreKg = 0;
    let exportStoreLots = 0;
    let reservedKg = 0;
    let shippedFromStoreKg = 0;
    let docsReadyLots = 0;
    let ectaReadyLots = 0;
    let shipReadyLots = 0;
    let loadedLots = 0;
    const requiredDocs = [
      'PERMIT',
      'CLEARANCE',
      'CHAMBER',
      'WAYBILL',
      'X1',
      'DECLARATION',
      'SHIPPING_INSTRUCTION',
      'LC',
    ];

    for (const lot of exportLots) {
      const onHand = num(lot.quantity);
      const run = runByOutputLot.get(lot.id);
      const stage = ((run?.stageResults ?? []) as Array<{
        stage?: string;
        outputLotId?: string | null;
        documents?: Array<{
          key: string;
          reference?: string | null;
          notes?: string | null;
          fileStorageKey?: string | null;
        }>;
        loadReport?: { loadedAt?: string | null } | null;
      }>).find(
        (row) =>
          row.outputLotId === lot.id &&
          (row.stage === 'Export Store' ||
            row.stage === 'Packaging & Export Store'),
      );
      const documents = stage?.documents ?? [];
      const docsAttached = requiredDocs.filter((key) => {
        const saved = documents.find((doc) => doc.key === key);
        return Boolean(
          saved?.reference?.trim() ||
            saved?.notes?.trim() ||
            saved?.fileStorageKey?.trim(),
        );
      }).length;
      const hasEcta = Boolean(
        lot.ectaGrade ||
          lot.ectaCertificateNumber ||
          lot.ectaMoisturePercent ||
          lot.ectaCuppingScore ||
          lot.ectaTestedAt,
      );
      const allocations = contracts.flatMap((contract) =>
        (contract.allocations ?? []).filter((row) => row.lotId === lot.id),
      );
      const reserved = allocations
        .filter((row) => {
          const parent = contracts.find((c) => c.id === row.contractId);
          return (
            parent &&
            [
              ExportContractStatus.DRAFT,
              ExportContractStatus.ALLOCATED,
              ExportContractStatus.STAGED,
            ].includes(parent.status)
          );
        })
        .reduce((sum, row) => sum + num(row.quantityKg), 0);
      const shipped = allocations
        .filter((row) => {
          const parent = contracts.find((c) => c.id === row.contractId);
          return (
            parent &&
            [
              ExportContractStatus.SHIPPED,
              ExportContractStatus.DELIVERED,
              ExportContractStatus.CLOSED,
            ].includes(parent.status)
          );
        })
        .reduce((sum, row) => sum + num(row.quantityKg), 0);

      if (onHand > 0.0005 || reserved > 0.0005 || shipped > 0.0005) {
        exportStoreLots += 1;
      }
      exportStoreKg += onHand;
      reservedKg += reserved;
      shippedFromStoreKg += shipped;
      if (docsAttached >= requiredDocs.length) docsReadyLots += 1;
      if (hasEcta) ectaReadyLots += 1;
      if (allocations.length > 0 && docsAttached >= requiredDocs.length && hasEcta) {
        shipReadyLots += 1;
      }
      if (stage?.loadReport?.loadedAt) loadedLots += 1;
      if (onHand > 0) {
        const grade = lot.grade?.trim() || 'Ungraded';
        gradeMap.set(grade, (gradeMap.get(grade) ?? 0) + onHand);
      }
    }

    let salesKg = 0;
    let salesValue = 0;
    const saleIds = new Set<string>();
    const salesTrend = new Map<string, { kg: number; value: number }>();
    const volumeTrend = new Map<
      string,
      { purchasedKg: number; packagedKg: number; shippedKg: number }
    >();
    const trendBucket = salesTrendBucket(from, to);

    for (const line of saleLines) {
      const lineKg = num(line.quantity);
      salesKg += lineKg;
      if (!saleIds.has(line.saleId)) {
        saleIds.add(line.saleId);
        salesValue += num(line.sale?.total);
      }
      const soldAt = line.sale?.createdAt;
      if (!soldAt) continue;
      const key = trendKey(new Date(soldAt), trendBucket);
      const point = salesTrend.get(key) ?? { kg: 0, value: 0 };
      point.kg += lineKg;
      point.value += num(line.lineTotal);
      salesTrend.set(key, point);
    }

    const openContracts = contracts.filter(
      (c) =>
        ![
          ExportContractStatus.CANCELLED,
          ExportContractStatus.CLOSED,
        ].includes(c.status),
    );
    const stagedKg = contracts
      .filter((c) => c.status === ExportContractStatus.STAGED)
      .reduce((sum, c) => sum + num(c.allocatedKg), 0);
    const shippedContractKg = contracts.reduce(
      (sum, c) => sum + num(c.shippedKg),
      0,
    );
    const openVolumeKg = openContracts.reduce(
      (sum, c) => sum + num(c.volumeKg),
      0,
    );
    const allocatedKg = openContracts.reduce(
      (sum, c) => sum + num(c.allocatedKg),
      0,
    );

    const purchaseTrendQb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('p.created_at', 'createdAt')
      .addSelect('line.quantity', 'quantity')
      .where('p.purchase_type = :type', { type: PurchaseType.EXPORT })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE });
    this.applyLocationScope(purchaseTrendQb, 'p.location_id', locationIds);
    applyDateRangeToQb(purchaseTrendQb, 'p.created_at', from, to);
    const purchaseRows = await purchaseTrendQb.getRawMany<{
      createdAt: Date;
      quantity: string;
    }>();
    for (const row of purchaseRows) {
      const key = trendKey(new Date(row.createdAt), trendBucket);
      const point = volumeTrend.get(key) ?? {
        purchasedKg: 0,
        packagedKg: 0,
        shippedKg: 0,
      };
      point.purchasedKg += num(row.quantity);
      volumeTrend.set(key, point);
    }
    for (const run of runs) {
      for (const result of run.stageResults ?? []) {
        if (
          String(result.stage) !== 'Packaging' &&
          String(result.stage) !== 'Export Store' &&
          String(result.stage) !== 'Packaging & Export Store'
        ) {
          continue;
        }
        if (!inPeriod(result.completedAt, from, to)) continue;
        const key = trendKey(new Date(result.completedAt), trendBucket);
        const point = volumeTrend.get(key) ?? {
          purchasedKg: 0,
          packagedKg: 0,
          shippedKg: 0,
        };
        point.packagedKg += num(
          (result as { packagedKg?: string }).packagedKg ?? result.outputQty,
        );
        volumeTrend.set(key, point);
      }
    }
    for (const contract of contracts) {
      if (!contract.shippedAt) continue;
      if (!inPeriod(contract.shippedAt.toISOString(), from, to)) continue;
      const key = trendKey(new Date(contract.shippedAt), trendBucket);
      const point = volumeTrend.get(key) ?? {
        purchasedKg: 0,
        packagedKg: 0,
        shippedKg: 0,
      };
      point.shippedKg += num(contract.shippedKg);
      volumeTrend.set(key, point);
    }

    const yieldPercent =
      cleaningInputKg > 0 ? (cleaningOutputKg / cleaningInputKg) * 100 : 0;
    const gross = num(pnl.grossProfit);
    const insights: Array<{
      id: string;
      tone: 'positive' | 'critical' | 'warn' | 'info' | 'profit';
      category: string;
      title: string;
      detail: string;
      href: string;
    }> = [];
    if (gross !== 0) {
      insights.push({
        id: 'export-profit',
        tone: gross >= 0 ? 'profit' : 'warn',
        category: 'Profit',
        title: `Export gross profit is ${gross.toLocaleString()} for this period.`,
        detail: `Revenue ${pnl.revenue} · COGS ${pnl.costOfGoodsSold}`,
        href: '/exports',
      });
    }
    if (exportStoreKg > 0) {
      insights.push({
        id: 'export-store',
        tone: 'info',
        category: 'Export store',
        title: `${kg(exportStoreKg)} kg is export-ready across ${exportStoreLots} lot${exportStoreLots === 1 ? '' : 's'}.`,
        detail: `${shipReadyLots} shipment-ready · ${docsReadyLots} with full documents · ${ectaReadyLots} with ECTA.`,
        href: '/exports',
      });
    }
    if (highLossRuns > 0) {
      insights.push({
        id: 'export-loss',
        tone: 'warn',
        category: 'Processing',
        title: `${highLossRuns} export cleaning run${highLossRuns === 1 ? '' : 's'} flagged High Loss.`,
        detail: `Loss ${kg(cleaningLossKg)} kg from ${kg(cleaningInputKg)} kg cleaned.`,
        href: '/process-runs?workflow=EXPORT',
      });
    }
    if (inventoryKg > 0 && openRuns === 0) {
      insights.push({
        id: 'export-ready-process',
        tone: 'info',
        category: 'Processing',
        title: `${kg(inventoryKg)} kg of export coffee is waiting to be processed.`,
        detail: 'Start an export run to move coffee through cleaning and packaging.',
        href: '/process-runs/new/export',
      });
    }

    const outstandingRow = await this.customerCreditRepo
      .createQueryBuilder('credit')
      .innerJoin('credit.sale', 'sale')
      .select('COALESCE(SUM(credit.balance::numeric), 0)', 'total')
      .where('credit.status IN (:...statuses)', {
        statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
      })
      .andWhere('sale.channel = :channel', { channel: SaleChannel.EXPORT })
      .getRawOne<{ total: string }>();

    return {
      flow: {
        purchaseCount: purchaseTotals.count,
        purchaseKg: kg(purchaseKg),
        purchaseValue: money(purchaseTotals.value),
        inventoryKg: kg(inventoryKg),
        inventoryValue: money(inventoryValue),
        processingStartedKg: kg(processingStartedKg),
        cleaningKg: kg(cleaningKg),
        packagingKg: kg(packagingKg),
        exportStoreKg: kg(exportStoreKg),
        exportStoreLots,
        reservedKg: kg(reservedKg),
        stagedKg: kg(stagedKg),
        shippedKg: kg(shippedContractKg || shippedFromStoreKg),
        openRuns,
        completedRuns,
        rejectKg: kg(rejectKg),
        salesCount: saleIds.size,
        salesKg: kg(salesKg),
        salesValue: money(salesValue),
        openContracts: openContracts.length,
        openVolumeKg: kg(openVolumeKg),
        allocatedKg: kg(allocatedKg),
      },
      activity: {
        cleaningInputKg: kg(cleaningInputKg),
        cleaningOutputKg: kg(cleaningOutputKg),
        cleaningLossKg: kg(cleaningLossKg),
        yieldPercent: yieldPercent.toFixed(1),
        highLossRuns,
        packagedKg: kg(packagedKgPeriod),
      },
      readiness: {
        docsReadyLots,
        ectaReadyLots,
        shipReadyLots,
        loadedLots,
        exportStoreLots,
      },
      charts: {
        processing: [
          { label: 'Purchase stock', value: round3(inventoryKg) },
          { label: 'Processing started', value: round3(processingStartedKg) },
          { label: 'Cleaning', value: round3(cleaningKg) },
          { label: 'Packaging', value: round3(packagingKg) },
          { label: 'Export store', value: round3(exportStoreKg) },
        ],
        stockMovement: [
          { label: 'Available', value: round3(inventoryKg) },
          {
            label: 'In process',
            value: round3(processingStartedKg + cleaningKg + packagingKg),
          },
          { label: 'Export store', value: round3(exportStoreKg) },
          { label: 'Reserved', value: round3(reservedKg) },
          {
            label: 'Shipped',
            value: round3(shippedContractKg || shippedFromStoreKg),
          },
        ],
        grades: [...gradeMap.entries()]
          .map(([label, value]) => ({ label, value: round3(value) }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 8),
        volumeTrend: [...volumeTrend.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, point]) => ({
            label,
            purchasedKg: round3(point.purchasedKg),
            packagedKg: round3(point.packagedKg),
            shippedKg: round3(point.shippedKg),
          })),
        salesTrend: [...salesTrend.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, point]) => ({
            label,
            kg: round3(point.kg),
            value: round3(point.value),
          })),
      },
      finance: pnl,
      customerCredit,
      supplierCredit,
      outstandingPayments: money(num(outstandingRow?.total)),
      insights: insights.slice(0, 6),
    };
  }

  private applyLocationScope(
    qb: { andWhere: (sql: string, params?: object) => unknown },
    column: string,
    locationIds: string[] | null,
  ) {
    if (locationIds?.length) {
      qb.andWhere(`${column} IN (:...dashLocationIds)`, {
        dashLocationIds: locationIds,
      });
    }
  }

  private async typedPurchaseTotals(
    type: PurchaseType,
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('COUNT(DISTINCT p.id)', 'count')
      .addSelect('COALESCE(SUM(line.lineTotal), 0)', 'value')
      .where('p.purchase_type = :type', { type })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('line.lot_id IS NOT NULL');
    this.applyLocationScope(qb, 'p.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'p.created_at', from, to);
    const row = await qb.getRawOne<{ count: string; value: string }>();
    return {
      count: parseInt(row?.count ?? '0', 10),
      value: num(row?.value),
    };
  }

  private async typedPurchaseKg(
    type: PurchaseType,
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('COALESCE(SUM(line.quantity::numeric), 0)', 'kg')
      .where('p.purchase_type = :type', { type })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('line.lot_id IS NOT NULL');
    this.applyLocationScope(qb, 'p.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'p.created_at', from, to);
    const row = await qb.getRawOne<{ kg: string }>();
    return num(row?.kg);
  }

  private async channelSaleLines(
    channel: SaleChannel,
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoinAndSelect('line.sale', 'sale')
      .innerJoinAndSelect('line.item', 'item')
      .leftJoinAndSelect('line.lot', 'lot')
      .where('sale.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('sale.channel = :channel', { channel });
    this.applyLocationScope(qb, 'sale.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'sale.created_at', from, to);
    return qb.getMany();
  }

  private async channelCustomerCredit(
    channel: SaleChannel,
    locationIds?: string[] | null,
  ) {
    const qb = this.customerCreditRepo
      .createQueryBuilder('credit')
      .innerJoin('credit.sale', 'sale')
      .select('COALESCE(SUM(credit.balance::numeric), 0)', 'total')
      .where('credit.status IN (:...statuses)', {
        statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
      })
      .andWhere('sale.channel = :channel', { channel });
    this.applyLocationScope(qb, 'sale.location_id', locationIds ?? null);
    const row = await qb.getRawOne<{ total: string }>();
    return money(num(row?.total));
  }

  private async typedSupplierCredit(
    type: PurchaseType,
    locationIds?: string[] | null,
  ) {
    const qb = this.supplierCreditRepo
      .createQueryBuilder('credit')
      .innerJoin('credit.purchase', 'purchase')
      .select('COALESCE(SUM(credit.balance::numeric), 0)', 'total')
      .where('credit.status IN (:...statuses)', {
        statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
      })
      .andWhere('purchase.purchase_type = :type', { type });
    this.applyLocationScope(qb, 'purchase.location_id', locationIds ?? null);
    const row = await qb.getRawOne<{ total: string }>();
    return money(num(row?.total));
  }

  private async buildExportPipeline() {
    const rows = await this.exportRepo
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(c.volume_kg::numeric), 0)', 'volumeKg')
      .addSelect('COALESCE(SUM(c.allocated_kg::numeric), 0)', 'allocatedKg')
      .addSelect('COALESCE(SUM(c.shipped_kg::numeric), 0)', 'shippedKg')
      .groupBy('c.status')
      .getRawMany<{
        status: string;
        count: string;
        volumeKg: string;
        allocatedKg: string;
        shippedKg: string;
      }>();

    const byStatus: Record<
      string,
      { count: number; volumeKg: string; allocatedKg: string; shippedKg: string }
    > = {};
    for (const r of rows) {
      byStatus[r.status] = {
        count: parseInt(r.count, 10),
        volumeKg: parseFloat(r.volumeKg).toFixed(3),
        allocatedKg: parseFloat(r.allocatedKg).toFixed(3),
        shippedKg: parseFloat(r.shippedKg).toFixed(3),
      };
    }

    const chart = [
      ExportContractStatus.DRAFT,
      ExportContractStatus.ALLOCATED,
      ExportContractStatus.STAGED,
      ExportContractStatus.SHIPPED,
      ExportContractStatus.DELIVERED,
      ExportContractStatus.CLOSED,
    ].map((status) => ({
      label: status,
      value: byStatus[status]?.count ?? 0,
      kg: Number(byStatus[status]?.volumeKg ?? 0),
    }));

    return { byStatus, chart };
  }

  async getOverview(from?: string, to?: string, userId?: string) {
    const access = userId
      ? await this.resolveAccess(userId)
      : this.unrestrictedAccess();
    const locationIds = access.locationIds;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().slice(0, 10);

    const stocksRaw = await this.stockRepo.find({
      relations: { location: true, item: true },
    });
    const stocks = inScopedLocations(stocksRaw, locationIds);

    let totalInventoryValue = 0;
    const valueByLocation: Record<string, { name: string; value: number }> = {};
    let linkedQty = 0;
    let unlinkedQty = 0;

    for (const s of stocks) {
      const qty = parseFloat(s.quantity);
      const value = qty * parseFloat(s.purchasePrice);
      totalInventoryValue += value;
      const locId = s.locationId;
      if (!valueByLocation[locId]) {
        valueByLocation[locId] = {
          name: s.location?.name ?? locId,
          value: 0,
        };
      }
      valueByLocation[locId].value += value;

      const isCoffee = !!s.item?.sku?.toUpperCase().startsWith('COF-');
      if (isCoffee || s.lotId) {
        if (s.lotId) linkedQty += Math.max(0, qty);
        else unlinkedQty += Math.max(0, qty);
      }
    }

    const dailySalesQb = this.saleRepo
      .createQueryBuilder('s')
      .select('COALESCE(SUM(s.total::numeric), 0)', 'total')
      .where('s.status = :status', { status: DocumentStatus.ACTIVE });
    this.applyLocationScope(dailySalesQb, 's.location_id', locationIds);
    applyDateRangeToQb(dailySalesQb, 's.created_at', from, to);
    const dailySales = await dailySalesQb.getRawOne<{ total: string }>();

    const dailyPurchasesQb = this.purchaseRepo
      .createQueryBuilder('p')
      .select('COALESCE(SUM(p.total::numeric), 0)', 'total')
      .where('p.status = :status', { status: DocumentStatus.ACTIVE });
    this.applyLocationScope(dailyPurchasesQb, 'p.location_id', locationIds);
    applyDateRangeToQb(dailyPurchasesQb, 'p.created_at', from, to);
    const dailyPurchases = await dailyPurchasesQb.getRawOne<{ total: string }>();

    const profitAndLoss = await this.computeProfitSummary(
      from,
      to,
      undefined,
      locationIds,
    );

    const bankAccounts = canViewFinance(access)
      ? await this.bankRepo.find({
      where: { isActive: true },
      order: { accountType: 'ASC', name: 'ASC' },
        })
      : [];
    const liquidityTotals =
      this.banksService.computeLiquidityTotals(bankAccounts);

    const showroomsRaw = await this.locationRepo.find({
      where: { type: LocationType.SHOWROOM, isActive: true },
    });
    const showrooms = locationIds
      ? showroomsRaw.filter((l) => locationIds.includes(l.id))
      : showroomsRaw;

    const fromIso = from;
    const toIso = to;

    const [
      pulse,
      commercial,
      contracts,
      qcHold,
      shrinkage,
      highMoisture,
    ] = await Promise.all([
      this.buildPulse(fromIso, toIso),
      this.buildCommercial(fromIso, toIso, liquidityTotals.totalLiquidity),
      this.buildContracts(today),
      (async () => {
        const qb = this.lotRepo
        .createQueryBuilder('lot')
        .select('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(lot.quantity::numeric), 0)', 'kg')
          .where('lot.status = :status', { status: LotStatus.HOLD });
        this.applyLocationScope(qb, 'lot.location_id', locationIds);
        return qb.getRawOne<{ count: string; kg: string }>();
      })(),
      (async () => {
        const qb = this.processRunRepo
          .createQueryBuilder('run')
          .leftJoinAndSelect('run.template', 'template')
          .where('run.status = :status', {
            status: ProcessRunStatus.COMPLETED,
          })
          .orderBy('run.completed_at', 'DESC')
          .take(40);
        this.applyLocationScope(qb, 'run.location_id', locationIds);
        applyDateRangeToQb(qb, 'run.completed_at', fromIso, toIso);
        return qb.getMany();
      })(),
      (async () => {
        const qb = this.lotRepo
          .createQueryBuilder('lot')
          .where('lot.status = :status', { status: LotStatus.ACTIVE })
          .andWhere('lot.form IN (:...forms)', {
            forms: [CoffeeForm.GREEN, CoffeeForm.PARCHMENT, CoffeeForm.CHERRY],
          })
          .orderBy('lot.moisture_percent', 'DESC')
          .take(20);
        this.applyLocationScope(qb, 'lot.location_id', locationIds);
        return qb.getMany();
      })(),
    ]);

    const shrinkageSignals = shrinkage
      .filter((r) => r.actualYieldPercent != null)
      .map((r) => {
        const expected = parseFloat(r.expectedYieldPercent);
        const actual = parseFloat(r.actualYieldPercent!);
        return {
          processRunId: r.id,
          runNumber: r.runNumber,
          expectedYieldPercent: r.expectedYieldPercent,
          actualYieldPercent: r.actualYieldPercent!,
          variancePercent: Number((actual - expected).toFixed(2)),
        };
      })
      .filter((s) => s.variancePercent <= -5)
      .slice(0, 8);

    const totalCoffeeQty = linkedQty + unlinkedQty;
    const lotLinkedStockPercent =
      totalCoffeeQty > 0
        ? Number(((linkedQty / totalCoffeeQty) * 100).toFixed(1))
        : 100;

    const recommendations = this.buildRecommendations({
      contracts,
      shrinkageSignals,
      highMoisture,
      lotLinkedStockPercent,
      unlinkedKg: unlinkedQty,
      pulse,
    });

    const [analytics, executiveInsights, market] = await Promise.all([
      this.buildAnalytics(stocks, fromIso, toIso, todayStr),
      this.buildExecutiveInsights(fromIso, toIso, todayStr, profitAndLoss),
      this.marketPrices.getDashboardMarket().catch((err) => {
        // Keep dashboard resilient if market feed is mid-sync.
        // eslint-disable-next-line no-console
        console.warn(
          `Dashboard market widget skipped: ${err instanceof Error ? err.message : err}`,
        );
        return null;
      }),
    ]);

    const collectionsLink =
      fromIso || toIso
        ? `/collections?${[
            fromIso ? `from=${fromIso}` : null,
            toIso ? `to=${toIso}` : null,
          ]
            .filter(Boolean)
            .join('&')}`
        : '/collections';

    return {
      currency: getAppCurrency(this.config),
      asOf: new Date().toISOString(),
      access: scopeMeta(access),
      totalInventoryValue: totalInventoryValue.toFixed(2),
      stockValueByLocation: Object.entries(valueByLocation).map(
        ([locationId, data]) => ({
          locationId,
          locationName: data.name,
          value: data.value.toFixed(2),
        }),
      ),
      showroomCount: showrooms.length,
      dailySales: parseFloat(dailySales?.total ?? '0').toFixed(2),
      dailyPurchases: parseFloat(dailyPurchases?.total ?? '0').toFixed(2),
      profitAndLoss,
      financialOverview: {
        cashTotal: liquidityTotals.cashTotal,
        bankTotal: liquidityTotals.bankTotal,
        totalLiquidity: liquidityTotals.totalLiquidity,
        /** @deprecated use totalLiquidity */
        totalBankBalance: liquidityTotals.totalLiquidity,
        bankAccounts: bankAccounts.map((a) => ({
          id: a.id,
          name: a.name,
          accountType: a.accountType,
          bankName: a.bankName,
          balance: a.balance,
          currencyCode: a.currencyCode,
        })),
      },
      period: {
        from: from ?? null,
        to: to ?? null,
      },
      pulse,
      traceability: {
        lotLinkedStockPercent,
        lotLinkedStockKg: linkedQty.toFixed(3),
        unlinkedStockKg: unlinkedQty.toFixed(3),
        qcHoldLots: parseInt(qcHold?.count ?? '0', 10),
        qcHoldKg: parseFloat(qcHold?.kg ?? '0').toFixed(3),
        shrinkageSignals,
      },
      commercial,
      contracts,
      recommendations,
      analytics,
      executiveInsights,
      market,
      links: {
        collectionsToday: collectionsLink,
        processWip: '/process-runs?status=IN_PROGRESS',
        greenLots: '/lots?form=GREEN&status=ACTIVE',
        qcHoldLots: '/lots?status=HOLD',
        localSales: '/sales?channel=LOCAL',
        localPurchases: '/purchases?purchaseType=LOCAL',
        exportPurchases: '/purchases?purchaseType=EXPORT',
        exportStaged: '/exports?status=STAGED',
        openContracts: '/exports',
        unlinkedInventory: '/inventory',
        notifications: '/notifications',
        reports: '/reports',
        profitLoss: '/reports?tab=profit-loss',
        insights: '/insights',
        credits: '/credits',
        marketPrices: '/market-prices',
      },
    };
  }

  private async buildPulse(from?: string, to?: string) {
    const intakeQb = this.collectionRepo
      .createQueryBuilder('c')
      .select('COALESCE(SUM(c.weight_kg::numeric), 0)', 'kg')
      .where('c.status = :status', { status: DocumentStatus.ACTIVE });
    applyDateRangeToQb(intakeQb, 'c.created_at', from, to);
    const intake = await intakeQb.getRawOne<{ kg: string }>();

    const wipStatuses = [
      ProcessRunStatus.IN_PROGRESS,
      ProcessRunStatus.QC_HOLD,
      ProcessRunStatus.READY,
    ];
    const wip = await this.processRunRepo
      .createQueryBuilder('run')
      .select('COUNT(*)', 'runs')
      .addSelect('COALESCE(SUM(run.quantity_input::numeric), 0)', 'kg')
      .where('run.status IN (:...statuses)', { statuses: wipStatuses })
      .getRawOne<{ runs: string; kg: string }>();

    const green = await this.lotRepo
      .createQueryBuilder('lot')
      .select('COALESCE(SUM(lot.quantity::numeric), 0)', 'kg')
      .where('lot.form = :form', { form: CoffeeForm.GREEN })
      .andWhere('lot.status = :status', { status: LotStatus.ACTIVE })
      .getRawOne<{ kg: string }>();

    const roastQb = this.lotRepo
      .createQueryBuilder('lot')
      .select('COALESCE(SUM(lot.quantity::numeric), 0)', 'kg')
      .where('lot.form IN (:...forms)', {
        forms: [CoffeeForm.ROASTED, CoffeeForm.PACKAGED],
      });
    applyDateRangeToQb(roastQb, 'lot.roast_date', from, to);
    const roastOutput = await roastQb.getRawOne<{ kg: string }>();

    const localSalesQb = this.saleRepo
      .createQueryBuilder('s')
      .select('COALESCE(SUM(s.total::numeric), 0)', 'total')
      .where('s.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('s.channel = :channel', { channel: SaleChannel.LOCAL });
    applyDateRangeToQb(localSalesQb, 's.created_at', from, to);
    const localSales = await localSalesQb.getRawOne<{ total: string }>();

    const staged = await this.exportRepo
      .createQueryBuilder('c')
      .select('COALESCE(SUM(c.allocated_kg::numeric), 0)', 'kg')
      .where('c.status = :status', { status: ExportContractStatus.STAGED })
      .getRawOne<{ kg: string }>();

    const openAlerts = await this.notificationRepo.count({
      where: { isRead: false },
    });

    return {
      intakeKgToday: parseFloat(intake?.kg ?? '0').toFixed(3),
      processWipKg: parseFloat(wip?.kg ?? '0').toFixed(3),
      processWipRuns: parseInt(wip?.runs ?? '0', 10),
      greenStockKg: parseFloat(green?.kg ?? '0').toFixed(3),
      roastOutputKgToday: parseFloat(roastOutput?.kg ?? '0').toFixed(3),
      localSalesToday: parseFloat(localSales?.total ?? '0').toFixed(2),
      exportStagedKg: parseFloat(staged?.kg ?? '0').toFixed(3),
      openAlerts,
    };
  }

  private async buildCommercial(
    from: string | undefined,
    to: string | undefined,
    totalLiquidity: string,
  ) {
    const channelRevenue = async (channel: SaleChannel) => {
      const qb = this.saleRepo
        .createQueryBuilder('s')
        .select('COALESCE(SUM(s.total::numeric), 0)', 'total')
        .where('s.status = :status', { status: DocumentStatus.ACTIVE })
        .andWhere('s.channel = :channel', { channel });
      applyDateRangeToQb(qb, 's.created_at', from, to);
      const row = await qb.getRawOne<{ total: string }>();
      return parseFloat(row?.total ?? '0').toFixed(2);
    };

    const [localRevenue, exportRevenue, customerCredit, supplierCredit] =
      await Promise.all([
        channelRevenue(SaleChannel.LOCAL),
        channelRevenue(SaleChannel.EXPORT),
        this.customerCreditRepo
          .createQueryBuilder('c')
          .select('COALESCE(SUM(c.balance::numeric), 0)', 'total')
          .where('c.status IN (:...statuses)', {
            statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
          })
          .getRawOne<{ total: string }>(),
        this.supplierCreditRepo
          .createQueryBuilder('c')
          .select('COALESCE(SUM(c.balance::numeric), 0)', 'total')
          .where('c.status IN (:...statuses)', {
            statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
          })
          .getRawOne<{ total: string }>(),
      ]);

    return {
      localRevenue,
      exportRevenue,
      customerCreditOutstanding: parseFloat(
        customerCredit?.total ?? '0',
      ).toFixed(2),
      supplierCreditOutstanding: parseFloat(
        supplierCredit?.total ?? '0',
      ).toFixed(2),
      totalLiquidity,
    };
  }

  private async buildContracts(today: Date) {
    const openStatuses = [
      ExportContractStatus.DRAFT,
      ExportContractStatus.ALLOCATED,
      ExportContractStatus.STAGED,
    ];
    const open = await this.exportRepo.find({
      where: { status: In(openStatuses) },
      order: { windowEnd: 'ASC' },
    });

    let openVolumeKg = 0;
    let allocatedKg = 0;
    const shipWindowRisk: Array<{
      contractId: string;
      contractNumber: string;
      windowEnd: string | null;
      daysRemaining: number | null;
      unallocatedKg: string;
      status: ExportContractStatus;
    }> = [];
    const missingDocs: Array<{
      contractId: string;
      contractNumber: string;
      missing: string[];
    }> = [];

    for (const c of open) {
      const vol = parseFloat(c.volumeKg);
      const alloc = parseFloat(c.allocatedKg);
      openVolumeKg += vol;
      allocatedKg += alloc;
      const unallocated = Math.max(0, vol - alloc);

      let daysRemaining: number | null = null;
      if (c.windowEnd) {
        const end = new Date(c.windowEnd);
        end.setHours(0, 0, 0, 0);
        daysRemaining = Math.ceil(
          (end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
        );
        if (daysRemaining <= 14 && unallocated > 0.001) {
          shipWindowRisk.push({
            contractId: c.id,
            contractNumber: c.contractNumber,
            windowEnd: c.windowEnd,
            daysRemaining,
            unallocatedKg: unallocated.toFixed(3),
            status: c.status,
          });
        }
      }

      const checklist = (c.docChecklist ?? []) as ExportDocCheckItem[];
      const missing = checklist.filter((d) => !d.done).map((d) => d.label);
      if (
        missing.length > 0 &&
        (c.status === ExportContractStatus.ALLOCATED ||
          c.status === ExportContractStatus.STAGED)
      ) {
        missingDocs.push({
          contractId: c.id,
          contractNumber: c.contractNumber,
          missing,
        });
      }
    }

    const coveragePercent =
      openVolumeKg > 0
        ? Number(((allocatedKg / openVolumeKg) * 100).toFixed(1))
        : 0;

    return {
      openContracts: open.length,
      openVolumeKg: openVolumeKg.toFixed(3),
      allocatedKg: allocatedKg.toFixed(3),
      coveragePercent,
      shipWindowRisk: shipWindowRisk.slice(0, 8),
      missingDocs: missingDocs.slice(0, 8),
    };
  }

  private buildRecommendations(input: {
    contracts: Awaited<ReturnType<DashboardService['buildContracts']>>;
    shrinkageSignals: Array<{
      processRunId: string;
      runNumber: string;
      variancePercent: number;
    }>;
    highMoisture: Lot[];
    lotLinkedStockPercent: number;
    unlinkedKg: number;
    pulse: { greenStockKg: string; processWipRuns: number };
  }): Recommendation[] {
    const out: Recommendation[] = [];

    for (const risk of input.contracts.shipWindowRisk) {
      out.push({
        id: `ship-${risk.contractId}`,
        severity: (risk.daysRemaining ?? 99) <= 7 ? 'critical' : 'warn',
        code: 'SHIP_WINDOW',
        title: `Cover ${risk.contractNumber} before window closes`,
        detail: `${risk.unallocatedKg} kg still unallocated · ${risk.daysRemaining ?? '?'} days left`,
        href: `/exports/${risk.contractId}`,
      });
    }

    for (const doc of input.contracts.missingDocs) {
      out.push({
        id: `docs-${doc.contractId}`,
        severity: 'warn',
        code: 'MISSING_DOCS',
        title: `Complete dossier for ${doc.contractNumber}`,
        detail: `Missing: ${doc.missing.slice(0, 3).join(', ')}`,
        href: `/exports/${doc.contractId}`,
      });
    }

    for (const s of input.shrinkageSignals.slice(0, 3)) {
      out.push({
        id: `shrink-${s.processRunId}`,
        severity: s.variancePercent <= -10 ? 'critical' : 'warn',
        code: 'SHRINKAGE',
        title: `Yield shortfall on ${s.runNumber}`,
        detail: `Actual vs expected: ${s.variancePercent}%`,
        href: `/process-runs/${s.processRunId}`,
      });
    }

    for (const lot of input.highMoisture) {
      const moisture = lot.moisturePercent
        ? parseFloat(lot.moisturePercent)
        : null;
      if (moisture == null || moisture < 12.5) continue;
      out.push({
        id: `moist-${lot.id}`,
        severity: moisture >= 13.5 ? 'critical' : 'warn',
        code: 'MOISTURE_RISK',
        title: `Prioritize ${lot.code} (moisture risk)`,
        detail: `${moisture}% moisture · ${lot.quantity} kg ${lot.form}`,
        href: `/lots/${lot.id}`,
      });
      if (out.filter((r) => r.code === 'MOISTURE_RISK').length >= 3) break;
    }

    if (input.lotLinkedStockPercent < 95 && input.unlinkedKg > 0) {
      out.push({
        id: 'unlink-stock',
        severity: 'info',
        code: 'LOT_LINK',
        title: 'Lot-link remaining coffee stock',
        detail: `${input.unlinkedKg.toFixed(0)} kg coffee stock without lot · ${input.lotLinkedStockPercent}% linked`,
        href: '/inventory',
      });
    }

    if (
      parseFloat(input.pulse.greenStockKg) > 0 &&
      input.contracts.openContracts > 0 &&
      input.contracts.coveragePercent < 80
    ) {
      out.push({
        id: 'allocate-green',
        severity: 'info',
        code: 'ALLOCATE_TO_CONTRACT',
        title: 'Allocate green stock to open contracts',
        detail: `${input.pulse.greenStockKg} kg green available · coverage ${input.contracts.coveragePercent}%`,
        href: '/exports',
      });
    }

    const severityRank = { critical: 0, warn: 1, info: 2 };
    return out
      .sort((a, b) => severityRank[a.severity] - severityRank[b.severity])
      .slice(0, 12);
  }

  private async computeProfitSummary(
    from?: string,
    to?: string,
    channel?: SaleChannel,
    locationIds?: string[] | null,
  ) {
    const saleLinesQb = this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoin('line.sale', 'sale')
      .andWhere('sale.status = :status', { status: DocumentStatus.ACTIVE });
    if (channel) {
      saleLinesQb.andWhere('sale.channel = :channel', { channel });
    }
    this.applyLocationScope(saleLinesQb, 'sale.location_id', locationIds ?? null);
    applyDateRangeToQb(saleLinesQb, 'sale.created_at', from, to);
    const lines = await saleLinesQb.getMany();

    let revenue = 0;
    let cost = 0;
    for (const line of lines) {
      revenue += parseFloat(line.lineTotal);
      cost += parseFloat(line.quantity) * parseFloat(line.purchaseCost);
    }

    // Expenses are company-wide; only attribute them on the combined overview.
    let totalExpenses = 0;
    if (!channel) {
    const expenseQb = this.expenseRepo.createQueryBuilder('expense');
    applyDateRangeToQb(expenseQb, 'expense.expense_date', from, to);
    const expenses = await expenseQb.getMany();
      totalExpenses = expenses.reduce((sum, e) => sum + parseFloat(e.amount), 0);
    }

    const grossProfit = revenue - cost;
    const netProfit = grossProfit - totalExpenses;
    return {
      revenue: revenue.toFixed(2),
      costOfGoodsSold: cost.toFixed(2),
      grossProfit: grossProfit.toFixed(2),
      totalExpenses: totalExpenses.toFixed(2),
      netProfit: netProfit.toFixed(2),
    };
  }

  private async buildAnalytics(
    stocks: StockLevel[],
    from: string | undefined,
    to: string | undefined,
    todayStr: string,
  ) {
    let totalStockKg = 0;
    let availableKg = 0;
    let reservedKg = 0;
    let stockValue = 0;
    let lowStockItems = 0;

    for (const s of stocks) {
      const qty = parseFloat(s.quantity);
      const reserved = parseFloat(s.reservedQuantity ?? '0');
      totalStockKg += qty;
      reservedKg += reserved;
      availableKg += Math.max(0, qty - reserved);
      stockValue += qty * parseFloat(s.purchasePrice);
      const reorder = s.reorderPoint != null ? parseFloat(s.reorderPoint) : null;
      if (reorder != null && qty <= reorder) lowStockItems += 1;
    }

    const exportStock = await this.exportRepo
      .createQueryBuilder('c')
      .select(
        `COALESCE(SUM(CASE WHEN c.status IN ('ALLOCATED','STAGED') THEN c.allocated_kg::numeric ELSE 0 END), 0)`,
        'reservedExport',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN c.status IN ('SHIPPED','DELIVERED','CLOSED') THEN c.shipped_kg::numeric ELSE 0 END), 0)`,
        'shippedAll',
      )
      .getRawOne<{ reservedExport: string; shippedAll: string }>();

    const purchasesQb = this.purchaseRepo
      .createQueryBuilder('p')
      .select('COALESCE(SUM(p.total::numeric), 0)', 'total')
      .where('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('p.purchase_type = :purchaseType', {
        purchaseType: PurchaseType.LOCAL,
      });
    applyDateRangeToQb(purchasesQb, 'p.created_at', from, to);
    const purchases = await purchasesQb.getRawOne<{ total: string }>();

    const salesByChannel = await this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoin('line.sale', 'sale')
      .select('sale.channel', 'channel')
      .addSelect('COALESCE(SUM(line.quantity::numeric), 0)', 'volumeKg')
      .addSelect('COALESCE(SUM(line."lineTotal"::numeric), 0)', 'value')
      .where('sale.status = :status', { status: DocumentStatus.ACTIVE })
      .groupBy('sale.channel');
    applyDateRangeToQb(salesByChannel, 'sale.created_at', from, to);
    const channelRows = await salesByChannel.getRawMany<{
      channel: string;
      volumeKg: string;
      value: string;
    }>();

    let localSalesValue = 0;
    let exportSalesValue = 0;
    let localSalesVolume = 0;
    let exportSalesVolume = 0;
    for (const r of channelRows) {
      if (r.channel === SaleChannel.EXPORT) {
        exportSalesValue += Number(r.value) || 0;
        exportSalesVolume += Number(r.volumeKg) || 0;
      } else {
        localSalesValue += Number(r.value) || 0;
        localSalesVolume += Number(r.volumeKg) || 0;
      }
    }

    const qualityQb = this.collectionRepo
      .createQueryBuilder('c')
      .select('COALESCE(SUM(c.accepted_weight_kg::numeric), 0)', 'accepted')
      .addSelect('COALESCE(SUM(c.rejected_weight_kg::numeric), 0)', 'rejected')
      .addSelect('COALESCE(SUM(c.weight_kg::numeric), 0)', 'total')
      .where('c.status = :status', { status: DocumentStatus.ACTIVE });
    applyDateRangeToQb(qualityQb, 'c.created_at', from, to);
    const quality = await qualityQb.getRawOne<{
      accepted: string;
      rejected: string;
      total: string;
    }>();
    const acceptedQty = Number(quality?.accepted ?? 0);
    const rejectedQty = Number(quality?.rejected ?? 0);
    const qualityTotal = acceptedQty + rejectedQty || Number(quality?.total ?? 0);
    const rejectionPercent =
      qualityTotal > 0 ? (rejectedQty / qualityTotal) * 100 : 0;

    const gradeRows = await this.lotRepo
      .createQueryBuilder('l')
      .select(`COALESCE(NULLIF(TRIM(l.grade), ''), 'Ungraded')`, 'grade')
      .addSelect('COALESCE(SUM(l.quantity::numeric), 0)', 'kg')
      .where('l.status = :st', { st: LotStatus.ACTIVE })
      .andWhere('l.form = :form', { form: CoffeeForm.GREEN })
      .groupBy('grade')
      .orderBy('kg', 'DESC')
      .getRawMany<{ grade: string; kg: string }>();

    const supplierQuality = await this.collectionRepo
      .createQueryBuilder('c')
      .innerJoin(Supplier, 'sup', 'sup.id = c.supplier_id')
      .select('sup.name', 'supplierName')
      .addSelect('COALESCE(SUM(c.weight_kg::numeric), 0)', 'totalKg')
      .addSelect(
        'COALESCE(SUM(c.rejected_weight_kg::numeric), 0)',
        'rejectedKg',
      )
      .where('c.status = :status', { status: DocumentStatus.ACTIVE })
      .groupBy('sup.name');
    applyDateRangeToQb(supplierQuality, 'c.created_at', from, to);
    const supplierRows = await supplierQuality.getRawMany<{
      supplierName: string;
      totalKg: string;
      rejectedKg: string;
    }>();
    const supplierRanking = supplierRows
      .map((r) => {
        const total = Number(r.totalKg) || 0;
        const rejected = Number(r.rejectedKg) || 0;
        return {
          supplierName: r.supplierName,
          totalKg: total.toFixed(3),
          rejectedKg: rejected.toFixed(3),
          rejectionPercent:
            total > 0 ? Number(((rejected / total) * 100).toFixed(1)) : 0,
        };
      })
      .filter((r) => Number(r.totalKg) > 0)
      .sort((a, b) => a.rejectionPercent - b.rejectionPercent)
      .slice(0, 8);

    const customerOpen = await this.customerCreditRepo
      .createQueryBuilder('c')
      .select(
        `COALESCE(SUM(CASE WHEN c.status != 'PAID' THEN c.balance::numeric ELSE 0 END), 0)`,
        'outstanding',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN c.status != 'PAID' AND c."dueDate" IS NOT NULL AND c."dueDate" < :today THEN c.balance::numeric ELSE 0 END), 0)`,
        'overdue',
      )
      .addSelect(
        `COALESCE(SUM(c.paid_amount::numeric), 0)`,
        'paid',
      )
      .addSelect(`COALESCE(SUM(c.amount::numeric), 0)`, 'invoiced')
      .setParameter('today', todayStr)
      .getRawOne<{
        outstanding: string;
        overdue: string;
        paid: string;
        invoiced: string;
      }>();

    const supplierOpen = await this.supplierCreditRepo
      .createQueryBuilder('c')
      .select(
        `COALESCE(SUM(CASE WHEN c.status != 'PAID' THEN c.balance::numeric ELSE 0 END), 0)`,
        'outstanding',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN c.status != 'PAID' AND c."dueDate" IS NOT NULL AND c."dueDate" < :today THEN c.balance::numeric ELSE 0 END), 0)`,
        'overdue',
      )
      .setParameter('today', todayStr)
      .getRawOne<{ outstanding: string; overdue: string }>();

    const processQb = this.processRunRepo
      .createQueryBuilder('run')
      .leftJoin(ProcessTemplate, 'tpl', 'tpl.id = run.template_id')
      .select('COALESCE(SUM(run.quantity_input::numeric), 0)', 'inputKg')
      .addSelect('COALESCE(SUM(run.quantity_output::numeric), 0)', 'outputKg')
      .addSelect('COALESCE(SUM(run.quantity_loss::numeric), 0)', 'lossKg')
      .addSelect(
        `COALESCE(SUM(CASE WHEN tpl.operation_type = 'ROAST' THEN run.quantity_output::numeric ELSE 0 END), 0)`,
        'roastKg',
      )
      .addSelect(
        `COALESCE(AVG(NULLIF(run.actual_yield_percent, NULL)::numeric), 0)`,
        'avgYield',
      )
      .where('run.status = :st', { st: ProcessRunStatus.COMPLETED });
    applyDateRangeToQb(processQb, 'run.completed_at', from, to);
    const process = await processQb.getRawOne<{
      inputKg: string;
      outputKg: string;
      lossKg: string;
      roastKg: string;
      avgYield: string;
    }>();

    const exportActive = await this.exportRepo.count({
      where: {
        status: In([
          ExportContractStatus.DRAFT,
          ExportContractStatus.ALLOCATED,
          ExportContractStatus.STAGED,
        ]),
      },
    });
    const pendingShipments = await this.exportRepo.count({
      where: {
        status: In([
          ExportContractStatus.ALLOCATED,
          ExportContractStatus.STAGED,
        ]),
      },
    });

    const exportShippedQb = this.exportRepo
      .createQueryBuilder('c')
      .select('COALESCE(SUM(c.shipped_kg::numeric), 0)', 'kg')
      .addSelect(
        'COALESCE(SUM(c.shipped_kg::numeric * c.price_per_kg::numeric), 0)',
        'value',
      )
      .where('c.status IN (:...st)', {
        st: [
          ExportContractStatus.SHIPPED,
          ExportContractStatus.DELIVERED,
          ExportContractStatus.CLOSED,
        ],
      });
    applyDateRangeToQb(exportShippedQb, 'c.shipped_at', from, to);
    const exportShipped = await exportShippedQb.getRawOne<{
      kg: string;
      value: string;
    }>();

    const exportOutstanding = await this.saleRepo
      .createQueryBuilder('s')
      .leftJoin('s.credit', 'credit')
      .select(
        `COALESCE(SUM(CASE WHEN s.channel = 'EXPORT' AND credit.status IN ('OPEN','PARTIAL') THEN credit.balance::numeric ELSE 0 END), 0)`,
        'outstanding',
      )
      .getRawOne<{ outstanding: string }>();

    const salesVolume = localSalesVolume + exportSalesVolume;
    const salesValue = localSalesValue + exportSalesValue;

    return {
      inventory: {
        totalStockKg: totalStockKg.toFixed(3),
        stockValue: stockValue.toFixed(2),
        availableKg: availableKg.toFixed(3),
        reservedKg: reservedKg.toFixed(3),
        exportStockKg: parseFloat(
          exportStock?.reservedExport ?? '0',
        ).toFixed(3),
        lowStockItems,
      },
      trading: {
        totalPurchases: parseFloat(purchases?.total ?? '0').toFixed(2),
        localSalesValue: localSalesValue.toFixed(2),
        exportSalesValue: exportSalesValue.toFixed(2),
        localSalesVolumeKg: localSalesVolume.toFixed(3),
        exportSalesVolumeKg: exportSalesVolume.toFixed(3),
        salesVolumeKg: salesVolume.toFixed(3),
        salesValue: salesValue.toFixed(2),
        chart: [
          { label: 'Local', value: Number(localSalesValue.toFixed(2)) },
          { label: 'Export', value: Number(exportSalesValue.toFixed(2)) },
        ],
      },
      quality: {
        acceptedQtyKg: acceptedQty.toFixed(3),
        rejectedQtyKg: rejectedQty.toFixed(3),
        rejectionPercent: Number(rejectionPercent.toFixed(1)),
        gradeDistribution: gradeRows.map((g) => ({
          grade: g.grade,
          kg: Number(Number(g.kg).toFixed(3)),
        })),
        supplierRanking,
      },
      finance: {
        totalReceivables: parseFloat(
          customerOpen?.outstanding ?? '0',
        ).toFixed(2),
        totalPayables: parseFloat(supplierOpen?.outstanding ?? '0').toFixed(2),
        customerOutstanding: parseFloat(
          customerOpen?.outstanding ?? '0',
        ).toFixed(2),
        supplierOutstanding: parseFloat(
          supplierOpen?.outstanding ?? '0',
        ).toFixed(2),
        overdueBalances: (
          parseFloat(customerOpen?.overdue ?? '0') +
          parseFloat(supplierOpen?.overdue ?? '0')
        ).toFixed(2),
        paidAmount: parseFloat(customerOpen?.paid ?? '0').toFixed(2),
        unpaidAmount: parseFloat(customerOpen?.outstanding ?? '0').toFixed(2),
        chart: [
          {
            label: 'Paid',
            value: Number(parseFloat(customerOpen?.paid ?? '0').toFixed(2)),
          },
          {
            label: 'Unpaid',
            value: Number(
              parseFloat(customerOpen?.outstanding ?? '0').toFixed(2),
            ),
          },
        ],
      },
      production: {
        processingVolumeKg: parseFloat(process?.inputKg ?? '0').toFixed(3),
        roastingVolumeKg: parseFloat(process?.roastKg ?? '0').toFixed(3),
        productionYieldPercent: Number(
          parseFloat(process?.avgYield ?? '0').toFixed(1),
        ),
        processingLossKg: parseFloat(process?.lossKg ?? '0').toFixed(3),
        wastageKg: parseFloat(process?.lossKg ?? '0').toFixed(3),
        chart: [
          {
            label: 'Input',
            value: Number(parseFloat(process?.inputKg ?? '0').toFixed(3)),
          },
          {
            label: 'Output',
            value: Number(parseFloat(process?.outputKg ?? '0').toFixed(3)),
          },
          {
            label: 'Loss',
            value: Number(parseFloat(process?.lossKg ?? '0').toFixed(3)),
          },
        ],
      },
      export: {
        exportVolumeKg: parseFloat(exportShipped?.kg ?? '0').toFixed(3),
        exportValue: parseFloat(exportShipped?.value ?? '0').toFixed(2),
        activeContracts: exportActive,
        pendingShipments,
        shippedQuantityKg: parseFloat(exportShipped?.kg ?? '0').toFixed(3),
        outstandingExportPayments: parseFloat(
          exportOutstanding?.outstanding ?? '0',
        ).toFixed(2),
      },
    };
  }

  private async buildExecutiveInsights(
    from: string | undefined,
    to: string | undefined,
    todayStr: string,
    profitAndLoss: {
      revenue: string;
      costOfGoodsSold: string;
      grossProfit: string;
    },
  ) {
    type Card = {
      id: string;
      tone: 'positive' | 'critical' | 'warn' | 'info' | 'profit';
      category: string;
      title: string;
      detail: string;
      href: string;
    };
    const cards: Card[] = [];

    const greenLots = await this.lotRepo
      .createQueryBuilder('l')
      .select('COALESCE(SUM(l.quantity::numeric), 0)', 'kg')
      .where('l.form = :form', { form: CoffeeForm.GREEN })
      .andWhere('l.status = :st', { st: LotStatus.ACTIVE })
      .getRawOne<{ kg: string }>();
    const greenKg = Number(greenLots?.kg ?? 0);

    const since30 = new Date();
    since30.setDate(since30.getDate() - 30);
    const burn = await this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoin('line.sale', 'sale')
      .select('COALESCE(SUM(line.quantity::numeric), 0)', 'kg')
      .where('sale.created_at >= :since', { since: since30 })
      .andWhere('sale.status = :st', { st: DocumentStatus.ACTIVE })
      .getRawOne<{ kg: string }>();
    const dailyDemand = (Number(burn?.kg ?? 0) || 0) / 30;
    const daysSupport =
      dailyDemand > 0.01 ? Math.round(greenKg / dailyDemand) : null;
    if (daysSupport != null) {
      cards.push({
        id: 'exec-stock-days',
        tone: daysSupport < 14 ? 'critical' : daysSupport < 28 ? 'warn' : 'positive',
        category: 'Stock',
        title: `Current green stock can support approximately ${daysSupport} days of projected demand.`,
        detail: `${greenKg.toFixed(0)} kg green · ~${dailyDemand.toFixed(1)} kg/day burn`,
        href: '/inventory',
      });
    }

    const overdue = await this.customerCreditRepo
      .createQueryBuilder('c')
      .select('COUNT(DISTINCT c.customer_id)', 'customers')
      .addSelect('COALESCE(SUM(c.balance::numeric), 0)', 'total')
      .where('c.status != :paid', { paid: CreditStatus.PAID })
      .andWhere('c."dueDate" IS NOT NULL')
      .andWhere('c."dueDate" < :today', { today: todayStr })
      .andWhere('c.balance::numeric > 0')
      .getRawOne<{ customers: string; total: string }>();
    const overdueCustomers = parseInt(overdue?.customers ?? '0', 10);
    const overdueTotal = Number(overdue?.total ?? 0);
    if (overdueCustomers > 0) {
      cards.push({
        id: 'exec-credit-overdue',
        tone: 'critical',
        category: 'Credit',
        title: `${overdueCustomers} customer${overdueCustomers === 1 ? '' : 's'} have overdue balances totaling ${overdueTotal.toLocaleString()} ETB.`,
        detail: 'Open Credits desk to prioritize collections',
        href: '/credits?overdue=1',
      });
    }

    // Highly critical: outstanding customer credit aged 60+ days from sale/credit date
    const criticalRows = await this.customerCreditRepo
      .createQueryBuilder('c')
      .where('c.status != :paid', { paid: CreditStatus.PAID })
      .andWhere('c.balance::numeric > 0')
      .andWhere(`c.created_at::date <= (CURRENT_DATE - INTERVAL '61 days')`)
      .getMany();
    if (criticalRows.length > 0) {
      const critBalance = criticalRows.reduce(
        (s, r) => s + parseFloat(r.balance),
        0,
      );
      const critCustomers = new Set(criticalRows.map((r) => r.customerId)).size;
      cards.push({
        id: 'exec-credit-highly-critical',
        tone: 'critical',
        category: 'Credit',
        title: `${critCustomers} customer${critCustomers === 1 ? '' : 's'} have highly critical credit (60+ days) totaling ${critBalance.toLocaleString()} ETB.`,
        detail: 'Review customer profiles and chase collections immediately',
        href: '/customers',
      });
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const prevMonthStart = new Date(monthStart);
    prevMonthStart.setMonth(prevMonthStart.getMonth() - 1);

    const rejThis = await this.collectionRepo
      .createQueryBuilder('c')
      .innerJoin(Supplier, 'sup', 'sup.id = c.supplier_id')
      .select('sup.name', 'name')
      .addSelect('COALESCE(SUM(c.weight_kg::numeric), 0)', 'total')
      .addSelect('COALESCE(SUM(c.rejected_weight_kg::numeric), 0)', 'rejected')
      .where('c.created_at >= :start', { start: monthStart })
      .groupBy('sup.name')
      .having('COALESCE(SUM(c.weight_kg::numeric), 0) > 0')
      .getRawMany<{ name: string; total: string; rejected: string }>();

    const rejPrev = await this.collectionRepo
      .createQueryBuilder('c')
      .innerJoin(Supplier, 'sup', 'sup.id = c.supplier_id')
      .select('sup.name', 'name')
      .addSelect('COALESCE(SUM(c.weight_kg::numeric), 0)', 'total')
      .addSelect('COALESCE(SUM(c.rejected_weight_kg::numeric), 0)', 'rejected')
      .where('c.created_at >= :prev AND c.created_at < :start', {
        prev: prevMonthStart,
        start: monthStart,
      })
      .groupBy('sup.name')
      .getRawMany<{ name: string; total: string; rejected: string }>();

    const prevMap = new Map(
      rejPrev.map((r) => {
        const t = Number(r.total) || 0;
        const rej = Number(r.rejected) || 0;
        return [r.name, t > 0 ? (rej / t) * 100 : 0];
      }),
    );
    let worst: { name: string; from: number; to: number } | null = null;
    for (const r of rejThis) {
      const t = Number(r.total) || 0;
      const rej = Number(r.rejected) || 0;
      const rate = t > 0 ? (rej / t) * 100 : 0;
      const prev = prevMap.get(r.name) ?? 0;
      if (prev > 0 && rate > prev + 2) {
        if (!worst || rate - prev > worst.to - worst.from) {
          worst = { name: r.name, from: prev, to: rate };
        }
      }
    }
    if (worst) {
      cards.push({
        id: 'exec-quality-rejection',
        tone: 'warn',
        category: 'Quality',
        title: `${worst.name}'s rejection rate increased from ${worst.from.toFixed(1)}% to ${worst.to.toFixed(1)}% this month.`,
        detail: 'Review receiving QC and supplier mix',
        href: '/collections',
      });
    } else if (rejThis.length > 0) {
      const top = rejThis
        .map((r) => {
          const t = Number(r.total) || 0;
          const rej = Number(r.rejected) || 0;
          return { name: r.name, rate: t > 0 ? (rej / t) * 100 : 0 };
        })
        .sort((a, b) => b.rate - a.rate)[0];
      if (top && top.rate >= 5) {
        cards.push({
          id: 'exec-quality-top',
          tone: 'warn',
          category: 'Quality',
          title: `${top.name} leads rejection at ${top.rate.toFixed(1)}% this month.`,
          detail: 'Monitor intake quality',
          href: '/collections',
        });
      }
    }

    const exportRecent = await this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoin('line.sale', 'sale')
      .select(
        `COALESCE(SUM(CASE WHEN sale.created_at >= :monthStart AND sale.channel = 'EXPORT' THEN line.quantity::numeric ELSE 0 END), 0)`,
        'thisMonth',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN sale.created_at >= :prev AND sale.created_at < :monthStart AND sale.channel = 'EXPORT' THEN line.quantity::numeric ELSE 0 END), 0)`,
        'prevMonth',
      )
      .where('sale.status = :st', { st: DocumentStatus.ACTIVE })
      .setParameter('monthStart', monthStart)
      .setParameter('prev', prevMonthStart)
      .getRawOne<{ thisMonth: string; prevMonth: string }>();
    const thisExp = Number(exportRecent?.thisMonth ?? 0);
    const prevExp = Number(exportRecent?.prevMonth ?? 0);
    if (prevExp > 0) {
      const pct = ((thisExp - prevExp) / prevExp) * 100;
      cards.push({
        id: 'exec-export-demand',
        tone: pct >= 0 ? 'info' : 'warn',
        category: 'Export',
        title:
          pct >= 0
            ? `Export demand is trending ${pct.toFixed(0)}% above last month (${thisExp.toFixed(0)} kg vs ${prevExp.toFixed(0)} kg).`
            : `Export volume is down ${Math.abs(pct).toFixed(0)}% vs last month.`,
        detail: 'Align green allocation and staging capacity',
        href: '/exports',
      });
    }

    const channelProfit = await this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoin('line.sale', 'sale')
      .select('sale.channel', 'channel')
      .addSelect('COALESCE(SUM(line."lineTotal"::numeric), 0)', 'revenue')
      .addSelect(
        'COALESCE(SUM(line.quantity::numeric * line.purchase_cost::numeric), 0)',
        'cogs',
      )
      .where('sale.status = :st', { st: DocumentStatus.ACTIVE })
      .groupBy('sale.channel');
    applyDateRangeToQb(channelProfit, 'sale.created_at', from, to);
    const profitRows = await channelProfit.getRawMany<{
      channel: string;
      revenue: string;
      cogs: string;
    }>();
    let localProfit = 0;
    let exportProfit = 0;
    for (const r of profitRows) {
      const p = (Number(r.revenue) || 0) - (Number(r.cogs) || 0);
      if (r.channel === SaleChannel.EXPORT) exportProfit += p;
      else localProfit += p;
    }
    const totalProfit = localProfit + exportProfit;
    if (totalProfit > 0) {
      const exportShare = Math.round((exportProfit / totalProfit) * 100);
      cards.push({
        id: 'exec-profit-mix',
        tone: 'profit',
        category: 'Profit',
        title: `Export sales generated ${exportShare}% of total coffee gross profit this period.`,
        detail: `Gross profit ${profitAndLoss.grossProfit} · export share of margin`,
        href: '/reports?tab=profit-loss',
      });
    }

    return cards.slice(0, 6);
  }

  private async buildLocalMarket(
    from?: string,
    to?: string,
    access?: DashboardAccess,
  ) {
    const locationIds = access?.locationIds ?? null;
    const pnl = await this.computeProfitSummary(
      from,
      to,
      SaleChannel.LOCAL,
      locationIds,
    );
    const [localLotIds, exportLotIds, stocksRaw, runsRaw, purchaseTotals, purchaseKg, saleLines, customerCredit, supplierCredit] =
      await Promise.all([
        this.purchaseLotIds(PurchaseType.LOCAL, locationIds),
        this.purchaseLotIds(PurchaseType.EXPORT, locationIds),
        this.stockRepo.find({
          relations: { item: true, lot: true, location: true },
        }),
        this.processRunRepo.find({ where: { workflow: PurchaseType.LOCAL } }),
        this.localPurchaseTotals(from, to, locationIds),
        this.localPurchaseKg(from, to, locationIds),
        this.localSaleLines(from, to, locationIds),
        this.localCustomerCredit(locationIds),
        this.localSupplierCredit(locationIds),
      ]);
    const stocks = inScopedLocations(stocksRaw, locationIds);
    const runs = inScopedLocations(runsRaw, locationIds);

    let inventoryKg = 0;
    let inventoryValue = 0;
    let salesStoreKg = 0;
    let salesStoreValue = 0;
    let rejectKg = 0;
    const storePacks = {
      roast1: emptyPack(),
      roast500: emptyPack(),
      ground1: emptyPack(),
      ground500: emptyPack(),
    };
    const byLocation = new Map<
      string,
      { locationName: string; value: number; kg: number }
    >();

    for (const stock of stocks) {
      if (!isLocalMarketStock(stock, localLotIds, exportLotIds)) continue;
      const qty = num(stock.quantity);
      if (qty <= 0) continue;
      const sku = (stock.item?.sku ?? '').trim().toUpperCase();
      const form = stock.lot?.form ?? null;
      const method = stock.lot?.processMethod ?? null;
      const kg = coffeeQuantityKg(qty, sku, form, method, stock.item?.unit);
      const value = qty * num(stock.purchasePrice);
      const bucket = localStockBucket(sku, form, method, stock.item?.itemType);
      if (bucket === 'sales') {
        salesStoreKg += kg;
        salesStoreValue += value;
        const pack = salesStorePack(sku, form, method);
        if (pack) {
          const row = storePacks[pack];
          row.packs += qty;
          row.kg += kg;
          row.value += value;
        }
      } else if (bucket === 'reject') {
        rejectKg += kg;
      } else {
        inventoryKg += kg;
        inventoryValue += value;
      }
      const locationId = stock.locationId;
      const row = byLocation.get(locationId) ?? {
        locationName: stock.location?.name ?? 'Location',
        value: 0,
        kg: 0,
      };
      row.value += value;
      row.kg += kg;
      byLocation.set(locationId, row);
    }

    const openStatuses = new Set<ProcessRunStatus>([
      ProcessRunStatus.IN_PROGRESS,
      ProcessRunStatus.QC_HOLD,
      ProcessRunStatus.READY,
    ]);
    let processingStartedKg = 0;
    let cleaningKg = 0;
    let roastGroundKg = 0;
    let cleaningInputKg = 0;
    let cleaningOutputKg = 0;
    let cleaningLossKg = 0;
    let highLossRuns = 0;
    let underScreenRuns = 0;
    let roastKg = 0;
    let groundKg = 0;

    for (const run of runs) {
      if (openStatuses.has(run.status)) {
        const stage = currentProcessStage(run);
        const kg = kgAtCurrentStage(run);
        if (stage === 'Processing Started') processingStartedKg += kg;
        else if (stage === 'Cleaning') cleaningKg += kg;
        else if (stage === 'Roast & Ground') roastGroundKg += kg;
      }
      for (const result of run.stageResults ?? []) {
        if (!inPeriod(result.completedAt, from, to)) continue;
        if (result.stage === 'Cleaning') {
          cleaningInputKg += num(result.inputQty);
          cleaningOutputKg += num(result.outputQty);
          cleaningLossKg += num(result.removedQty);
          if (result.warnings?.includes('HIGH_LOSS')) highLossRuns += 1;
          if (result.warnings?.includes('UNDER_SCREEN')) underScreenRuns += 1;
        }
        if (result.stage === 'Roast & Ground') {
          const roastQty = parseFloat(result.roastQty ?? '');
          const groundQty = parseFloat(result.groundQty ?? '');
          if (Number.isFinite(roastQty) || Number.isFinite(groundQty)) {
            roastKg += Number.isFinite(roastQty) ? roastQty : 0;
            groundKg += Number.isFinite(groundQty) ? groundQty : 0;
          } else {
            roastKg += num(result.outputQty);
          }
        }
      }
    }

    const saleIds = new Set<string>();
    let salesKg = 0;
    let salesValue = 0;
    let soldRoastKg = 0;
    let soldGroundKg = 0;
    let soldRoastValue = 0;
    let soldGroundValue = 0;
    const trend = new Map<string, { roastKg: number; groundKg: number }>();
    const trendBucket = salesTrendBucket(from, to);
    for (const line of saleLines) {
      const sku = (line.item?.sku ?? '').trim().toUpperCase();
      const form = line.lot?.form ?? null;
      const method = line.lot?.processMethod ?? null;
      const lineKg = coffeeQuantityKg(
        num(line.quantity),
        sku,
        form,
        method,
        line.item?.unit,
      );
      salesKg += lineKg;
      if (!saleIds.has(line.saleId)) {
        saleIds.add(line.saleId);
        salesValue += num(line.sale?.total);
      }
      const kind = salesStoreKind(sku, method);
      if (!kind || lineKg <= 0) continue;
      const lineValue = num(line.lineTotal);
      if (kind === 'roast') {
        soldRoastKg += lineKg;
        soldRoastValue += lineValue;
      } else {
        soldGroundKg += lineKg;
        soldGroundValue += lineValue;
      }
      const soldAt = line.sale?.createdAt;
      if (!soldAt) continue;
      const key = trendKey(new Date(soldAt), trendBucket);
      const point = trend.get(key) ?? { roastKg: 0, groundKg: 0 };
      point[kind === 'roast' ? 'roastKg' : 'groundKg'] += lineKg;
      trend.set(key, point);
    }

    const yieldPercent =
      cleaningInputKg > 0 ? (cleaningOutputKg / cleaningInputKg) * 100 : 0;
    const gross = num(pnl.grossProfit);
    const insights: Array<{
      id: string;
      tone: 'positive' | 'critical' | 'warn' | 'info' | 'profit';
      category: string;
      title: string;
      detail: string;
      href: string;
    }> = [];
    if (gross !== 0) {
      insights.push({
        id: 'local-profit',
        tone: gross >= 0 ? 'profit' : 'warn',
        category: 'Sales',
        title: `Local sales gross profit is ${gross.toLocaleString()} for this period.`,
        detail: `Revenue ${pnl.revenue} · cost ${pnl.costOfGoodsSold}`,
        href: '/sales?channel=LOCAL',
      });
    }
    if (highLossRuns > 0 || underScreenRuns > 0) {
      insights.push({
        id: 'local-cleaning',
        tone: 'warn',
        category: 'Cleaning',
        title: `${highLossRuns} cleaning run${highLossRuns === 1 ? '' : 's'} flagged high loss, ${underScreenRuns} under screen.`,
        detail: `Loss ${kg(cleaningLossKg)} kg from ${kg(cleaningInputKg)} kg cleaned.`,
        href: '/process-runs',
      });
    }
    if (inventoryKg > 0 && processingStartedKg + cleaningKg + roastGroundKg === 0) {
      insights.push({
        id: 'local-ready',
        tone: 'info',
        category: 'Inventory',
        title: `${kg(inventoryKg)} kg of local coffee is available to start processing.`,
        detail: 'Purchased coffee stays in inventory until a process run is created.',
        href: '/process-runs',
      });
    }
    if (num(customerCredit) > 0) {
      insights.push({
        id: 'local-credit',
        tone: 'info',
        category: 'Credit',
        title: `Local customer credit outstanding is ${num(customerCredit).toLocaleString()}.`,
        detail: 'Open balances are limited to local-market sales.',
        href: '/credits',
      });
    }

    const onHandChart = [
      { label: 'Inventory', value: round3(inventoryKg) },
      { label: 'Started', value: round3(processingStartedKg) },
      { label: 'Cleaning', value: round3(cleaningKg) },
      { label: 'Roast & ground', value: round3(roastGroundKg) },
      { label: 'Sales store', value: round3(salesStoreKg) },
      { label: 'Reject', value: round3(rejectKg) },
    ];

    return {
      channel: 'LOCAL' as const,
      currency: getAppCurrency(this.config),
      asOf: new Date().toISOString(),
      period: { from: from ?? null, to: to ?? null },
      pipeline: {
        purchaseCount: purchaseTotals.count,
        purchaseKg: kg(purchaseKg),
        purchaseValue: money(purchaseTotals.value),
        inventoryKg: kg(inventoryKg),
        inventoryValue: money(inventoryValue),
        processingStartedKg: kg(processingStartedKg),
        cleaningKg: kg(cleaningKg),
        roastGroundKg: kg(roastGroundKg),
        salesStoreKg: kg(salesStoreKg),
        salesStoreValue: money(salesStoreValue),
        rejectKg: kg(rejectKg),
        salesCount: saleIds.size,
        salesKg: kg(salesKg),
        salesValue: money(salesValue),
      },
      onHandChart,
      activity: {
        cleaningInputKg: kg(cleaningInputKg),
        cleaningOutputKg: kg(cleaningOutputKg),
        cleaningLossKg: kg(cleaningLossKg),
        yieldPercent: yieldPercent.toFixed(2),
        highLossRuns,
        underScreenRuns,
        roastKg: kg(roastKg),
        groundKg: kg(groundKg),
      },
      tradingChart: [
        { label: 'Purchases', value: round2(purchaseTotals.value) },
        { label: 'Local sales', value: round2(salesValue) },
      ],
      salesStore: {
        roast: {
          kg1: packRow(storePacks.roast1),
          kg500: packRow(storePacks.roast500),
        },
        ground: {
          kg1: packRow(storePacks.ground1),
          kg500: packRow(storePacks.ground500),
        },
        availableKg: kg(salesStoreKg),
        availableValue: money(salesStoreValue),
        soldKg: kg(soldRoastKg + soldGroundKg),
        soldValue: money(soldRoastValue + soldGroundValue),
        soldRoastKg: kg(soldRoastKg),
        soldRoastValue: money(soldRoastValue),
        soldGroundKg: kg(soldGroundKg),
        soldGroundValue: money(soldGroundValue),
        trend: [...trend.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, point]) => ({
            label: trendLabel(label, trendBucket),
            roastKg: round3(point.roastKg),
            groundKg: round3(point.groundKg),
          })),
      },
      finance: {
        revenue: pnl.revenue,
        costOfGoodsSold: pnl.costOfGoodsSold,
        grossProfit: pnl.grossProfit,
        netProfit: pnl.netProfit,
        customerCredit,
        supplierCredit,
      },
      stockByLocation: [...byLocation.entries()]
        .map(([locationId, row]) => ({
          locationId,
          locationName: row.locationName,
          value: money(row.value),
          kg: kg(row.kg),
        }))
        .sort((a, b) => num(b.value) - num(a.value)),
      executiveInsights: insights.slice(0, 4),
    };
  }

  private async purchaseLotIds(
    type: PurchaseType,
    locationIds?: string[] | null,
  ): Promise<Set<string>> {
    const qb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('line.lot_id', 'lotId')
      .where('p.purchase_type = :type', { type })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('line.lot_id IS NOT NULL');
    this.applyLocationScope(qb, 'p.location_id', locationIds ?? null);
    const rows = await qb.getRawMany<Record<string, string>>();
    return new Set(
      rows
        .map((row) => row.lotId ?? row.lotid ?? '')
        .filter((id) => id.length > 0),
    );
  }

  private async localPurchaseTotals(
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('COUNT(DISTINCT p.id)', 'count')
      .addSelect('COALESCE(SUM(line.lineTotal), 0)', 'value')
      .where('p.purchase_type = :type', { type: PurchaseType.LOCAL })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('line.lot_id IS NOT NULL');
    this.applyLocationScope(qb, 'p.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'p.created_at', from, to);
    const row = await qb.getRawOne<{ count: string; value: string }>();
    return {
      count: parseInt(row?.count ?? '0', 10),
      value: num(row?.value),
    };
  }

  private async localPurchaseKg(
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.purchaseRepo
      .createQueryBuilder('p')
      .innerJoin('p.lines', 'line')
      .select('COALESCE(SUM(line.quantity::numeric), 0)', 'kg')
      .where('p.purchase_type = :type', { type: PurchaseType.LOCAL })
      .andWhere('p.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('line.lot_id IS NOT NULL');
    this.applyLocationScope(qb, 'p.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'p.created_at', from, to);
    const row = await qb.getRawOne<{ kg: string }>();
    return num(row?.kg);
  }

  private async localSaleLines(
    from?: string,
    to?: string,
    locationIds?: string[] | null,
  ) {
    const qb = this.saleLineRepo
      .createQueryBuilder('line')
      .innerJoinAndSelect('line.sale', 'sale')
      .innerJoinAndSelect('line.item', 'item')
      .leftJoinAndSelect('line.lot', 'lot')
      .where('sale.status = :status', { status: DocumentStatus.ACTIVE })
      .andWhere('sale.channel = :channel', { channel: SaleChannel.LOCAL });
    this.applyLocationScope(qb, 'sale.location_id', locationIds ?? null);
    applyDateRangeToQb(qb, 'sale.created_at', from, to);
    return qb.getMany();
  }

  private async localCustomerCredit(locationIds?: string[] | null) {
    const qb = this.customerCreditRepo
      .createQueryBuilder('credit')
      .innerJoin('credit.sale', 'sale')
      .select('COALESCE(SUM(credit.balance::numeric), 0)', 'total')
      .where('credit.status IN (:...statuses)', {
        statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
      })
      .andWhere('sale.channel = :channel', { channel: SaleChannel.LOCAL });
    this.applyLocationScope(qb, 'sale.location_id', locationIds ?? null);
    const row = await qb.getRawOne<{ total: string }>();
    return money(num(row?.total));
  }

  private async localSupplierCredit(locationIds?: string[] | null) {
    const qb = this.supplierCreditRepo
      .createQueryBuilder('credit')
      .innerJoin('credit.purchase', 'purchase')
      .select('COALESCE(SUM(credit.balance::numeric), 0)', 'total')
      .where('credit.status IN (:...statuses)', {
        statuses: [CreditStatus.OPEN, CreditStatus.PARTIAL],
      })
      .andWhere('purchase.purchase_type = :type', { type: PurchaseType.LOCAL });
    this.applyLocationScope(qb, 'purchase.location_id', locationIds ?? null);
    const row = await qb.getRawOne<{ total: string }>();
    return money(num(row?.total));
  }

  private redactLocalByPermissions(
    data: Record<string, unknown>,
    access: DashboardAccess,
  ) {
    const out = { ...data } as Record<string, any>;
    const pipeline = { ...(out.pipeline ?? {}) };
    const activity = { ...(out.activity ?? {}) };
    const finance = { ...(out.finance ?? {}) };
    const salesStore = { ...(out.salesStore ?? {}) };

    if (!hasPerm(access, 'purchase.read')) {
      pipeline.purchaseCount = 0;
      pipeline.purchaseKg = '0.000';
      pipeline.purchaseValue = '0.00';
    }
    if (!hasPerm(access, 'inventory.read', 'lot.read')) {
      pipeline.inventoryKg = '0.000';
      pipeline.inventoryValue = '0.00';
      pipeline.salesStoreKg = '0.000';
      pipeline.salesStoreValue = '0.00';
      pipeline.rejectKg = '0.000';
      out.stockByLocation = [];
      out.onHandChart = [];
    }
    if (!hasPerm(access, 'process.read')) {
      pipeline.processingStartedKg = '0.000';
      pipeline.cleaningKg = '0.000';
      pipeline.roastGroundKg = '0.000';
      activity.cleaningInputKg = '0.000';
      activity.cleaningOutputKg = '0.000';
      activity.cleaningLossKg = '0.000';
      activity.yieldPercent = '0.0';
      activity.highLossRuns = 0;
      activity.underScreenRuns = 0;
      activity.roastKg = '0.000';
      activity.groundKg = '0.000';
    }
    if (!hasPerm(access, 'sales.read')) {
      pipeline.salesCount = 0;
      pipeline.salesKg = '0.000';
      pipeline.salesValue = '0.00';
      salesStore.soldKg = '0.000';
      salesStore.soldValue = '0.00';
      salesStore.soldRoastKg = '0.000';
      salesStore.soldRoastValue = '0.00';
      salesStore.soldGroundKg = '0.000';
      salesStore.soldGroundValue = '0.00';
      salesStore.trend = [];
      out.tradingChart = [];
      out.executiveInsights = (out.executiveInsights ?? []).filter(
        (insight: { category?: string }) => insight.category !== 'Sales',
      );
    }
    if (!canViewFinance(access)) {
      finance.revenue = '0.00';
      finance.costOfGoodsSold = '0.00';
      finance.grossProfit = '0.00';
      finance.netProfit = '0.00';
      finance.customerCredit = '0.00';
      finance.supplierCredit = '0.00';
      out.executiveInsights = (out.executiveInsights ?? []).filter(
        (insight: { category?: string }) =>
          insight.category !== 'Sales' && insight.category !== 'Credit',
      );
    } else {
      if (!hasPerm(access, 'credit.read')) {
        finance.customerCredit = '0.00';
        finance.supplierCredit = '0.00';
        out.executiveInsights = (out.executiveInsights ?? []).filter(
          (insight: { category?: string }) => insight.category !== 'Credit',
        );
      }
      if (!hasPerm(access, 'profit_loss.read', 'reports.read', 'bank.read')) {
        finance.revenue = '0.00';
        finance.costOfGoodsSold = '0.00';
        finance.grossProfit = '0.00';
        finance.netProfit = '0.00';
        out.executiveInsights = (out.executiveInsights ?? []).filter(
          (insight: { category?: string }) => insight.category !== 'Sales',
        );
      }
    }

    out.pipeline = pipeline;
    out.activity = activity;
    out.finance = finance;
    out.salesStore = salesStore;
    return out;
  }

  private redactExportByPermissions(
    data: Record<string, unknown>,
    access: DashboardAccess,
  ) {
    const out = { ...data } as Record<string, any>;
    if (!canViewFinance(access)) {
      out.finance = {
        revenue: '0.00',
        costOfGoodsSold: '0.00',
        grossProfit: '0.00',
        netProfit: '0.00',
      };
      out.commercial = {
        ...(out.commercial ?? {}),
        exportRevenue: '0.00',
        customerCreditOutstanding: '0.00',
        totalLiquidity: '0.00',
        outstandingExportPayments: '0.00',
        supplierCredit: '0.00',
      };
      out.financialOverview = {
        ...(out.financialOverview ?? {}),
        totalBankBalance: '0.00',
        totalCashBalance: '0.00',
        totalLiquidity: '0.00',
        accounts: [],
      };
    }
    if (!hasPerm(access, 'purchase.read') && out.flow) {
      out.flow = {
        ...out.flow,
        purchaseCount: 0,
        purchaseKg: '0.000',
        purchaseValue: '0.00',
      };
    }
    if (!hasPerm(access, 'sales.read') && out.flow) {
      out.flow = {
        ...out.flow,
        salesCount: 0,
        salesKg: '0.000',
        salesValue: '0.00',
      };
    }
    if (!hasPerm(access, 'process.read') && out.activity) {
      out.activity = {
        ...out.activity,
        cleaningInputKg: '0.000',
        cleaningOutputKg: '0.000',
        cleaningLossKg: '0.000',
        yieldPercent: '0.0',
        highLossRuns: 0,
        packagedKg: '0.000',
      };
    }
    return out;
  }
}

function num(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : parseFloat(value ?? '');
  return Number.isFinite(n) ? n : 0;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function kg(value: number): string {
  return round3(value).toFixed(3);
}

function money(value: number): string {
  return round2(value).toFixed(2);
}

function inPeriod(
  value: Date | string | null | undefined,
  from?: string,
  to?: string,
): boolean {
  if (!from && !to) return true;
  if (!value) return false;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return false;
  if (from && time < new Date(from).getTime()) return false;
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (time > end.getTime()) return false;
  }
  return true;
}

function coffeeQuantityKg(
  qty: number,
  sku: string,
  form: string | null,
  method: string | null,
  unit: string | null | undefined,
): number {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const packaged =
    form === CoffeeForm.PACKAGED ||
    (unit ?? '').toLowerCase() === 'pcs' ||
    sku.endsWith('-1KG') ||
    sku.endsWith('-500') ||
    sku.endsWith('-250');
  if (!packaged) return qty;
  let size = 1;
  if (sku.endsWith('-500') || /^0\.5/.test(method ?? '')) size = 0.5;
  else if (sku.endsWith('-250') || /250\s*g/i.test(method ?? '')) size = 0.25;
  else {
    const match = (method ?? '').match(/([\d.]+)\s*kg/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (parsed > 0) size = parsed;
    }
  }
  return round3(qty * size);
}

function localStockBucket(
  sku: string,
  form: string | null,
  method: string | null,
  itemType: string | null | undefined,
): 'inventory' | 'sales' | 'reject' {
  if (sku === 'COF-REJECT' || method === 'Reject') return 'reject';
  if (
    form === CoffeeForm.ROASTED ||
    form === CoffeeForm.FLOUR ||
    form === CoffeeForm.PACKAGED ||
    itemType === 'FINISHED' ||
    sku.startsWith('COF-ROAST') ||
    sku.startsWith('COF-GROUND') ||
    method === 'Roast & Ground' ||
    method === 'Roast coffee' ||
    method === 'Ground coffee'
  ) {
    return 'sales';
  }
  return 'inventory';
}

function isLocalMarketStock(
  stock: StockLevel,
  localLotIds: Set<string>,
  exportLotIds: Set<string>,
): boolean {
  const sku = (stock.item?.sku ?? '').trim().toUpperCase();
  const code = (stock.lot?.code ?? '').trim().toUpperCase();
  const form = stock.lot?.form ?? null;
  const method = stock.lot?.processMethod ?? null;
  const coffee =
    sku.startsWith('COF-') ||
    sku.startsWith('LOT-') ||
    code.startsWith('LOT-') ||
    code.startsWith('PR-') ||
    !!form;
  if (!coffee) return false;
  const lotId = stock.lotId ?? stock.lot?.id ?? null;
  if (lotId && exportLotIds.has(lotId) && !localLotIds.has(lotId)) {
    return false;
  }
  if (lotId && localLotIds.has(lotId)) return true;
  if (
    method === 'Cleaning' ||
    method === 'Roast coffee' ||
    method === 'Ground coffee' ||
    method === 'Roast & Ground' ||
    method === 'Reject' ||
    method === '1 kg' ||
    method === '0.5 kg'
  ) {
    return true;
  }
  // Outputs created by a local process run, not seeded demo lots.
  return code.startsWith('PR-') || code.includes('-CLN') || code.includes('-RJ');
}

type PackTotals = { packs: number; kg: number; value: number };

function emptyPack(): PackTotals {
  return { packs: 0, kg: 0, value: 0 };
}

function packRow(row: PackTotals) {
  return {
    packs: round3(row.packs),
    kg: kg(row.kg),
    value: money(row.value),
  };
}

/** Roast and ground finished coffee. Ground is matched first so combined names stay with ground only when the SKU is ground. */
function salesStoreKind(
  sku: string,
  method: string | null,
): 'roast' | 'ground' | null {
  const process = method ?? '';
  if (sku.startsWith('COF-GROUND') || process === 'Ground coffee') return 'ground';
  if (
    sku.startsWith('COF-ROAST') ||
    process === 'Roast coffee' ||
    process === 'Roast & Ground'
  ) {
    return 'roast';
  }
  return null;
}

function salesStorePack(
  sku: string,
  form: string | null,
  method: string | null,
): 'roast1' | 'roast500' | 'ground1' | 'ground500' | null {
  const kind = salesStoreKind(sku, method);
  if (!kind) return null;
  const process = method ?? '';
  const half = sku.endsWith('-500') || /^0\.5/.test(process);
  const one = sku.endsWith('-1KG') || process === '1 kg';
  if (!half && !one) return null;
  if (form !== CoffeeForm.PACKAGED && !half && !one) return null;
  if (kind === 'roast') return half ? 'roast500' : 'roast1';
  return half ? 'ground500' : 'ground1';
}

function salesTrendBucket(from?: string, to?: string): 'day' | 'month' {
  if (!from || !to) return 'month';
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'month';
  return end - start <= 62 * 24 * 60 * 60 * 1000 ? 'day' : 'month';
}

function trendKey(date: Date, bucket: 'day' | 'month'): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  if (bucket === 'month') return `${year}-${month}`;
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const TREND_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function trendLabel(key: string, bucket: 'day' | 'month'): string {
  const [year, month, day] = key.split('-');
  const monthName = TREND_MONTHS[Number(month) - 1] ?? month;
  if (bucket === 'day') return `${Number(day)} ${monthName}`;
  return `${monthName} ${year}`;
}
