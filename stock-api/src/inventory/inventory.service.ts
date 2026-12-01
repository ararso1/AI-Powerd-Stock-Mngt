import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as XLSX from 'xlsx';
import { DataSource, Not, Repository } from 'typeorm';
import {
  DeleteActor,
  DeletePolicyService,
} from '../common/delete-policy.service';
import {
  LotEventType,
  LotStatus,
  StockAdjustmentDirection,
  StockAdjustmentReason,
  StockMovementDirection,
  StockMovementSourceType,
} from '../common/enums';
import {
  applyDateRangeToQb,
  applyIlikeSearch,
  paginatedQueryBuilder,
  sumFilteredQueryBuilder,
} from '../common/utils/query.util';
import {
  EXPORT_SELLABLE_STOCK_SQL,
  PROCESS_AVAILABLE_STOCK_SQL,
  REJECT_STOCK_SQL,
  SALES_STORE_STOCK_SQL,
  SELLABLE_STOCK_SQL,
} from '../common/utils/sale-stock.util';
import { Item } from '../database/entities/item.entity';
import { Location } from '../database/entities/location.entity';
import { Lot } from '../database/entities/lot.entity';
import { LotEvent } from '../database/entities/lot-event.entity';
import { StockAdjustment } from '../database/entities/stock-adjustment.entity';
import { StockLevel } from '../database/entities/stock-level.entity';
import { StockMovement } from '../database/entities/stock-movement.entity';
import { StockService } from './stock.service';
import { LowStockService } from '../notifications/low-stock.service';
import { CreateInventoryDto, UpdateInventoryDto } from './dto/inventory.dto';
import { InventoryListQueryDto } from './dto/inventory-list-query.dto';
import {
  CreateStockAdjustmentDto,
  StockAdjustmentListQueryDto,
} from './dto/stock-adjustment.dto';
import { StockMovementListQueryDto } from './dto/stock-movement-list-query.dto';
import type { UploadedExcelFile } from './dto/uploaded-file.interface';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(StockLevel)
    private readonly stockRepo: Repository<StockLevel>,
    @InjectRepository(Item)
    private readonly itemRepo: Repository<Item>,
    @InjectRepository(Location)
    private readonly locationRepo: Repository<Location>,
    @InjectRepository(StockAdjustment)
    private readonly adjustmentRepo: Repository<StockAdjustment>,
    @InjectRepository(StockMovement)
    private readonly movementRepo: Repository<StockMovement>,
    @InjectRepository(Lot)
    private readonly lotRepo: Repository<Lot>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly stockService: StockService,
    private readonly lowStockService: LowStockService,
    private readonly deletePolicy: DeletePolicyService,
  ) {}

  async findAll(query: InventoryListQueryDto) {
    const filteredQb = this.buildInventoryFilterQb(query);
    const [totals, page] = await Promise.all([
      sumFilteredQueryBuilder(filteredQb, [
        {
          key: 'quantity',
          sql: 'COALESCE(SUM(stock.quantity::numeric), 0)',
          decimals: 3,
        },
        {
          key: 'inventoryValue',
          sql: 'COALESCE(SUM(stock.quantity::numeric * stock.purchase_price::numeric), 0)',
        },
      ]),
      paginatedQueryBuilder(
        filteredQb
          .clone()
          .leftJoinAndSelect('stock.item', 'item')
          .leftJoinAndSelect('stock.location', 'location')
          .leftJoinAndSelect('stock.lot', 'lot')
          .orderBy('stock.updated_at', 'DESC'),
        query.page,
        query.limit,
      ),
    ]);

    return { ...page, totals };
  }

  private buildInventoryFilterQb(query: InventoryListQueryDto) {
    const qb = this.stockRepo.createQueryBuilder('stock');

    if (query.locationId) {
      qb.andWhere('stock.location_id = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.lotId) {
      qb.andWhere('stock.lot_id = :lotId', { lotId: query.lotId });
    }
    if (query.form || query.cropYear || query.grade) {
      qb.innerJoin('stock.lot', 'lot_filter');
      if (query.form) {
        qb.andWhere('lot_filter.form = :form', { form: query.form });
      }
      if (query.cropYear) {
        qb.andWhere('lot_filter.crop_year = :cropYear', {
          cropYear: query.cropYear,
        });
      }
      if (query.grade) {
        qb.andWhere('UPPER(lot_filter.grade) = UPPER(:grade)', {
          grade: query.grade.trim(),
        });
      }
    }
    if (query.stockGroup === 'process') {
      qb.andWhere(PROCESS_AVAILABLE_STOCK_SQL);
    } else if (query.stockGroup === 'sales') {
      qb.andWhere(SALES_STORE_STOCK_SQL);
    } else if (query.stockGroup === 'reject') {
      qb.andWhere(REJECT_STOCK_SQL);
    }
    applyDateRangeToQb(qb, 'stock.updated_at', query.from, query.to);
    if (query.forExportSale === 'true') {
      qb.andWhere(EXPORT_SELLABLE_STOCK_SQL);
    } else if (query.forSale === 'true') {
      qb.andWhere(SELLABLE_STOCK_SQL);
    }
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      qb.andWhere(
        `(EXISTS (
            SELECT 1 FROM items item_filter
            WHERE item_filter.id = stock.item_id
              AND (item_filter.description ILIKE :term OR item_filter.sku ILIKE :term)
          )
          OR EXISTS (
            SELECT 1 FROM lots lot_search
            WHERE lot_search.id = stock.lot_id
              AND lot_search.code ILIKE :term
          ))`,
        { term },
      );
    }

    return qb;
  }

  async findLowStock(query: InventoryListQueryDto) {
    return this.lowStockService.findAllLowStock(query);
  }

  async findOne(id: string) {
    const stock = await this.stockRepo.findOne({
      where: { id },
      relations: { item: true, location: true, lot: true },
    });
    if (!stock) throw new NotFoundException('Inventory record not found');
    return stock;
  }

  async create(dto: CreateInventoryDto) {
    await this.ensureLocation(dto.locationId);
    let item = dto.sku
      ? await this.itemRepo.findOne({ where: { sku: dto.sku } })
      : null;
    if (!item) {
      item = await this.itemRepo.save(
        this.itemRepo.create({
          sku: dto.sku ?? null,
          description: dto.description,
          unit: dto.unit ?? null,
          itemType: dto.itemType,
        }),
      );
    }

    if (this.stockService.isCoffeeItem(item)) {
      throw new BadRequestException(
        'Coffee stock is received on a lot. Create a green-bean lot, then purchase it into this warehouse.',
      );
    }

    const existing = await this.stockService.getStock(dto.locationId, item.id);
    if (existing) {
      const adjusted = await this.stockService.adjust({
        locationId: dto.locationId,
        itemId: item.id,
        quantityDelta: dto.quantity,
        purchasePrice: dto.purchasePrice,
      });
      if (dto.reorderPoint !== undefined) {
        adjusted.reorderPoint = dto.reorderPoint.toFixed(3);
        const saved = await this.stockRepo.save(adjusted);
        await this.lowStockService.evaluateAfterReorderPointChange(saved.id);
        return saved;
      }
      return adjusted;
    }

    const saved = await this.stockRepo.save(
      this.stockRepo.create({
        locationId: dto.locationId,
        itemId: item.id,
        lotId: null,
        quantity: dto.quantity.toFixed(3),
        purchasePrice: dto.purchasePrice.toFixed(2),
        reorderPoint:
          dto.reorderPoint !== undefined ? dto.reorderPoint.toFixed(3) : null,
      }),
    );
    await this.lowStockService.evaluateInitialStock(saved.id);
    return saved;
  }

  async update(id: string, dto: UpdateInventoryDto) {
    const stock = await this.findOne(id);

    const itemChanged =
      dto.description !== undefined ||
      dto.sku !== undefined ||
      dto.unit !== undefined ||
      dto.itemType !== undefined;

    if (itemChanged) {
      if (dto.description !== undefined) {
        const description = dto.description.trim();
        if (!description) {
          throw new BadRequestException('description cannot be empty');
        }
        stock.item.description = description;
      }
      if (dto.sku !== undefined) {
        const sku =
          dto.sku === null || dto.sku.trim() === '' ? null : dto.sku.trim();
        if (sku) {
          const existing = await this.itemRepo.findOne({
            where: { sku, id: Not(stock.itemId) },
          });
          if (existing) {
            throw new ConflictException('SKU already in use by another item');
          }
        }
        stock.item.sku = sku;
      }
      if (dto.unit !== undefined) {
        stock.item.unit =
          dto.unit === null || dto.unit.trim() === '' ? null : dto.unit.trim();
      }
      if (dto.itemType !== undefined) {
        stock.item.itemType = dto.itemType;
      }
      await this.itemRepo.save(stock.item);
    }

    if (dto.purchasePrice !== undefined) {
      stock.purchasePrice = dto.purchasePrice.toFixed(2);
    }
    if (dto.reorderPoint !== undefined) {
      stock.reorderPoint =
        dto.reorderPoint === null ? null : dto.reorderPoint.toFixed(3);
    }
    const saved = await this.stockRepo.save(stock);

    if (dto.reorderPoint !== undefined) {
      await this.lowStockService.evaluateAfterReorderPointChange(saved.id);
    }

    return saved;
  }

  async findAdjustments(query: StockAdjustmentListQueryDto) {
    const qb = this.adjustmentRepo
      .createQueryBuilder('adj')
      .leftJoinAndSelect('adj.item', 'item')
      .leftJoinAndSelect('adj.location', 'location')
      .leftJoinAndSelect('adj.lot', 'lot')
      .leftJoinAndSelect('adj.createdBy', 'createdBy')
      .orderBy('adj.created_at', 'DESC');

    if (query.locationId) {
      qb.andWhere('adj.location_id = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.itemId) {
      qb.andWhere('adj.item_id = :itemId', { itemId: query.itemId });
    }
    if (query.direction) {
      qb.andWhere('adj.direction = :direction', {
        direction: query.direction,
      });
    }
    if (query.reason) {
      qb.andWhere('adj.reason = :reason', { reason: query.reason });
    }
    applyIlikeSearch(qb, query.search, [
      'adj.notes',
      'adj.reference',
      'item.description',
      'item.sku',
      'lot.code',
    ]);
    applyDateRangeToQb(qb, 'adj.created_at', query.from, query.to);

    return paginatedQueryBuilder(qb, query.page, query.limit);
  }

  async findMovements(query: StockMovementListQueryDto) {
    const qb = this.movementRepo
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.item', 'item')
      .leftJoinAndSelect('m.location', 'location')
      .leftJoinAndSelect('m.lot', 'lot')
      .leftJoinAndSelect('m.createdBy', 'createdBy')
      .orderBy('m.moved_at', 'DESC');

    if (query.locationId) {
      qb.andWhere('m.location_id = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.itemId) {
      qb.andWhere('m.item_id = :itemId', { itemId: query.itemId });
    }
    if (query.lotId) {
      qb.andWhere('m.lot_id = :lotId', { lotId: query.lotId });
    }
    if (query.direction) {
      qb.andWhere('m.direction = :direction', { direction: query.direction });
    }
    if (query.sourceType) {
      qb.andWhere('m.source_type = :sourceType', {
        sourceType: query.sourceType,
      });
    }
    if (query.purchaseType) {
      qb.andWhere('m.reference_type = :purchaseRef', {
        purchaseRef: 'purchase',
      }).andWhere(
        `EXISTS (
          SELECT 1 FROM purchases p
          WHERE p.id = m.reference_id
            AND p.purchase_type = :purchaseType
        )`,
        { purchaseType: query.purchaseType },
      );
    }
    applyIlikeSearch(qb, query.search, [
      'm.reference',
      'm.batch_code',
      'm.grade',
      'm.notes',
      'item.description',
      'item.sku',
      'lot.code',
    ]);
    applyDateRangeToQb(qb, 'm.moved_at', query.from, query.to);

    return paginatedQueryBuilder(qb, query.page, query.limit);
  }

  async createAdjustment(dto: CreateStockAdjustmentDto, userId?: string) {
    await this.ensureLocation(dto.locationId);
    const item = await this.itemRepo.findOne({ where: { id: dto.itemId } });
    if (!item) throw new BadRequestException('Item not found');

    const isCoffee = this.stockService.isCoffeeItem(item);
    const coffeeOutReasons = new Set<StockAdjustmentReason>([
      StockAdjustmentReason.MOISTURE_LOSS,
      StockAdjustmentReason.SHRINKAGE,
      StockAdjustmentReason.QC_REJECT,
    ]);

    if (coffeeOutReasons.has(dto.reason) && !dto.lotId) {
      throw new BadRequestException(
        `${dto.reason} requires a lot (lotId)`,
      );
    }
    if (isCoffee && !dto.lotId) {
      throw new BadRequestException(
        'Coffee stock adjustments require a lot (lotId)',
      );
    }
    if (
      coffeeOutReasons.has(dto.reason) &&
      dto.direction !== StockAdjustmentDirection.OUT
    ) {
      throw new BadRequestException(
        `${dto.reason} adjustments must use direction "out"`,
      );
    }

    if (
      dto.direction === StockAdjustmentDirection.OUT &&
      (dto.reason === StockAdjustmentReason.FOUND ||
        dto.reason === StockAdjustmentReason.OPENING)
    ) {
      throw new BadRequestException(
        `${dto.reason} adjustments must use direction "in"`,
      );
    }
    if (
      dto.direction === StockAdjustmentDirection.IN &&
      (dto.reason === StockAdjustmentReason.DAMAGE ||
        dto.reason === StockAdjustmentReason.LOSS ||
        coffeeOutReasons.has(dto.reason))
    ) {
      throw new BadRequestException(
        `${dto.reason} adjustments must use direction "out"`,
      );
    }

    const lotId = dto.lotId ?? null;
    if (lotId) {
      const lot = await this.lotRepo.findOne({ where: { id: lotId } });
      if (!lot) throw new BadRequestException('Lot not found');
      if (lot.itemId && lot.itemId !== dto.itemId) {
        throw new BadRequestException('Lot does not match item');
      }
      if (lot.locationId && lot.locationId !== dto.locationId) {
        throw new BadRequestException(
          'Lot is not at the selected location',
        );
      }
      if (lot.status !== LotStatus.ACTIVE) {
        throw new BadRequestException('Lot is not active');
      }
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const adjustmentRepo = manager.getRepository(StockAdjustment);
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);

      const quantityBefore = await this.stockService.getQuantity(
        dto.locationId,
        dto.itemId,
        manager,
        lotId,
      );

      const delta =
        dto.direction === StockAdjustmentDirection.IN
          ? Math.abs(dto.quantity)
          : -Math.abs(dto.quantity);

      if (dto.direction === StockAdjustmentDirection.OUT) {
        if (quantityBefore < Math.abs(dto.quantity)) {
          throw new BadRequestException(
            `Insufficient stock for adjustment. Available: ${quantityBefore}, requested: ${dto.quantity}`,
          );
        }
      }

      await this.stockService.adjust(
        {
          locationId: dto.locationId,
          itemId: dto.itemId,
          quantityDelta: delta,
          purchasePrice:
            dto.direction === StockAdjustmentDirection.IN
              ? dto.purchasePrice
              : undefined,
          lotId,
          meta: {
            sourceType: this.mapAdjustReasonToSource(dto.reason),
            referenceType: 'stock_adjustment',
            reference: dto.reference?.trim() || dto.reason,
            createdById: userId ?? null,
            notes: dto.notes?.trim() || null,
          },
        },
        manager,
      );

      if (lotId) {
        const lot = await lotRepo.findOne({ where: { id: lotId } });
        if (lot) {
          const nextQty = Math.max(0, parseFloat(lot.quantity) + delta);
          lot.quantity = nextQty.toFixed(3);
          await lotRepo.save(lot);
          await eventRepo.save(
            eventRepo.create({
              lotId,
              eventType: LotEventType.ADJUSTED,
              quantity: Math.abs(dto.quantity).toFixed(3),
              fromLocationId:
                dto.direction === StockAdjustmentDirection.OUT
                  ? dto.locationId
                  : null,
              toLocationId:
                dto.direction === StockAdjustmentDirection.IN
                  ? dto.locationId
                  : null,
              notes:
                dto.notes?.trim() ||
                `Stock ${dto.direction} · ${dto.reason}`,
              createdById: userId ?? null,
              metadata: {
                reason: dto.reason,
                direction: dto.direction,
                reference: dto.reference ?? null,
              },
            }),
          );
        }
      }

      const quantityAfter = quantityBefore + delta;
      const saved = await adjustmentRepo.save(
        adjustmentRepo.create({
          locationId: dto.locationId,
          itemId: dto.itemId,
          lotId,
          direction: dto.direction,
          quantity: Math.abs(dto.quantity).toFixed(3),
          quantityBefore: quantityBefore.toFixed(3),
          quantityAfter: quantityAfter.toFixed(3),
          reason: dto.reason,
          notes: dto.notes?.trim() || null,
          reference: dto.reference?.trim() || null,
          createdById: userId ?? null,
        }),
      );
      return { id: saved.id, quantityBefore };
    });

    await this.lowStockService.evaluate(
      dto.locationId,
      dto.itemId,
      result.quantityBefore,
      lotId,
    );

    return this.adjustmentRepo.findOne({
      where: { id: result.id },
      relations: { item: true, location: true, lot: true, createdBy: true },
    });
  }

  async remove(id: string, actor?: DeleteActor) {
    const stock = await this.findOne(id);
    if (this.deletePolicy.canHardDelete(actor)) {
      await this.stockRepo.remove(stock);
      return { success: true, mode: 'hard' as const };
    }
    await this.stockRepo.softRemove(stock);
    return { success: true, mode: 'soft' as const };
  }

  async bulkImport(locationId: string, file: UploadedExcelFile) {
    await this.ensureLocation(locationId);
    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    const results: { row: number; status: string; id?: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const description = String(
        row.description ?? row.Description ?? row.item ?? '',
      ).trim();
      const quantity = parseFloat(
        String(row.quantity ?? row.Quantity ?? row.qty ?? 0),
      );
      const purchasePrice = parseFloat(
        String(
          row.purchasePrice ??
            row.purchase_price ??
            row.price ??
            row.PurchasePrice ??
            0,
        ),
      );
      const reorderPointRaw = row.reorderPoint ?? row.reorder_point;
      const reorderPoint =
        reorderPointRaw !== undefined && reorderPointRaw !== ''
          ? parseFloat(String(reorderPointRaw))
          : undefined;

      if (!description || Number.isNaN(quantity)) {
        results.push({ row: i + 2, status: 'skipped: invalid row' });
        continue;
      }

      try {
        const saved = await this.create({
          description,
          locationId,
          quantity,
          purchasePrice: Number.isNaN(purchasePrice) ? 0 : purchasePrice,
          sku: row.sku ? String(row.sku) : undefined,
          reorderPoint:
            reorderPoint !== undefined && !Number.isNaN(reorderPoint)
              ? reorderPoint
              : undefined,
        });
        results.push({ row: i + 2, status: 'imported', id: saved.id });
      } catch (e) {
        results.push({
          row: i + 2,
          status: `error: ${e instanceof Error ? e.message : 'unknown'}`,
        });
      }
    }

    return {
      imported: results.filter((r) => r.status === 'imported').length,
      results,
    };
  }

  private mapAdjustReasonToSource(
    reason: StockAdjustmentReason,
  ): StockMovementSourceType {
    switch (reason) {
      case StockAdjustmentReason.DAMAGE:
        return StockMovementSourceType.DAMAGE;
      case StockAdjustmentReason.LOSS:
      case StockAdjustmentReason.MOISTURE_LOSS:
      case StockAdjustmentReason.SHRINKAGE:
        return StockMovementSourceType.WASTAGE;
      case StockAdjustmentReason.RETURN:
        return StockMovementSourceType.SALE_RETURN;
      case StockAdjustmentReason.QC_REJECT:
        return StockMovementSourceType.REJECTION;
      case StockAdjustmentReason.FOUND:
      case StockAdjustmentReason.OPENING:
      case StockAdjustmentReason.COUNT:
      case StockAdjustmentReason.OTHER:
      default:
        return StockMovementSourceType.ADJUSTMENT;
    }
  }

  private async ensureLocation(locationId: string) {
    const loc = await this.locationRepo.findOne({ where: { id: locationId } });
    if (!loc) throw new BadRequestException('Location not found');
  }
}
