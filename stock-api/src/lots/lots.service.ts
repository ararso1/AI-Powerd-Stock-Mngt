import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import {
  DeletePolicyService,
  type DeleteActor,
} from '../common/delete-policy.service';
import {
  applyDateRangeToQb,
  applyIlikeSearch,
  paginatedQueryBuilder,
} from '../common/utils/query.util';
import {
  CoffeeForm,
  LotEventType,
  LotQcPhase,
  LotStatus,
} from '../common/enums';
import { Lot } from '../database/entities/lot.entity';
import { LotEvent } from '../database/entities/lot-event.entity';
import { Location } from '../database/entities/location.entity';
import { Item } from '../database/entities/item.entity';
import {
  AdvanceLotQcDto,
  AppendLotEventDto,
  CreateLotDto,
  MergeLotsDto,
  SplitLotDto,
  UpdateLotDto,
} from './dto/lot.dto';
import { LotListQueryDto } from './dto/lot-list-query.dto';

const LOT_RELATIONS = {
  item: true,
  location: true,
  createdBy: true,
  parentLot: true,
  inspector: true,
} as const;

@Injectable()
export class LotsService {
  constructor(
    @InjectRepository(Lot)
    private readonly lotRepo: Repository<Lot>,
    @InjectRepository(LotEvent)
    private readonly eventRepo: Repository<LotEvent>,
    @InjectRepository(Location)
    private readonly locationRepo: Repository<Location>,
    @InjectRepository(Item)
    private readonly itemRepo: Repository<Item>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly deletePolicy: DeletePolicyService,
  ) {}

  findAll(query: LotListQueryDto) {
    const qb = this.lotRepo
      .createQueryBuilder('lot')
      .leftJoinAndSelect('lot.item', 'item')
      .leftJoinAndSelect('lot.location', 'location')
      .leftJoinAndSelect('lot.createdBy', 'createdBy')
      .orderBy('lot.created_at', 'DESC');

    if (query.locationId) {
      qb.andWhere('lot.location_id = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.itemId) {
      qb.andWhere('lot.item_id = :itemId', { itemId: query.itemId });
    }
    if (query.form) {
      qb.andWhere('lot.form = :form', { form: query.form });
    }
    if (query.status) {
      qb.andWhere('lot.status = :status', { status: query.status });
    }
    if (query.cropYear) {
      qb.andWhere('lot.crop_year = :cropYear', { cropYear: query.cropYear });
    }
    if (query.grade) {
      qb.andWhere('lot.grade ILIKE :grade', { grade: `%${query.grade}%` });
    }
    applyDateRangeToQb(qb, 'lot.created_at', query.from, query.to);
    applyIlikeSearch(qb, query.search, [
      'lot.code',
      'lot.grade',
      'lot.region',
      'lot.variety',
      'item.description',
      'item.sku',
    ]);

    return paginatedQueryBuilder(qb, query.page, query.limit);
  }

  async findOne(id: string) {
    const lot = await this.lotRepo.findOne({
      where: { id },
      relations: LOT_RELATIONS,
    });
    if (!lot) throw new NotFoundException('Lot not found');
    return lot;
  }

  async timeline(id: string) {
    await this.findOne(id);
    return this.eventRepo.find({
      where: { lotId: id },
      relations: {
        createdBy: true,
        fromLocation: true,
        toLocation: true,
        relatedLot: true,
      },
      order: { createdAt: 'ASC' },
    });
  }

  async suggestNextCode() {
    return { code: await this.nextLotCode() };
  }

  async create(dto: CreateLotDto, userId?: string) {
    if (dto.locationId) await this.assertLocation(dto.locationId);
    const itemId = await this.resolveCatalogItem(dto);

    const code = dto.code?.trim() || (await this.nextLotCode());
    await this.assertCodeUnique(code);

    const lotId = await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);

      const lot = await lotRepo.save(
        lotRepo.create({
          code,
          itemId,
          locationId: dto.locationId ?? null,
          form: dto.form ?? CoffeeForm.GREEN,
          grade: dto.grade ?? null,
          cropYear: dto.cropYear ?? null,
          variety: dto.variety ?? null,
          processMethod: dto.processMethod ?? null,
          region: dto.region ?? null,
          zone: dto.zone ?? null,
          woreda: dto.woreda ?? null,
          kebele: dto.kebele ?? null,
          moisturePercent:
            dto.moisturePercent !== undefined
              ? dto.moisturePercent.toFixed(2)
              : null,
          screenSize: dto.screenSize?.trim() || null,
          cuppingScore:
            dto.cuppingScore !== undefined
              ? dto.cuppingScore.toFixed(2)
              : null,
          defectCount: dto.defectCount ?? null,
          defectLevel: dto.defectLevel?.trim() || null,
          quantity: dto.quantity.toFixed(3),
          status: LotStatus.ACTIVE,
          notes: dto.notes ?? null,
          createdById: userId ?? null,
        }),
      );

      await eventRepo.save(
        eventRepo.create({
          lotId: lot.id,
          eventType: LotEventType.CREATED,
          quantity: lot.quantity,
          toLocationId: lot.locationId,
          notes: dto.notes ?? 'Lot created',
          createdById: userId ?? null,
          metadata: { code: lot.code, form: lot.form },
        }),
      );

      return lot.id;
    });

    return this.findOne(lotId);
  }

  async update(id: string, dto: UpdateLotDto) {
    const lot = await this.findOne(id);
    if (lot.status === LotStatus.VOIDED) {
      throw new BadRequestException('Cannot update a voided lot');
    }
    if (dto.locationId) await this.assertLocation(dto.locationId);
    if (dto.itemId) await this.assertItem(dto.itemId);

    if (dto.itemId !== undefined) lot.itemId = dto.itemId;
    if (dto.locationId !== undefined) lot.locationId = dto.locationId;
    if (dto.form !== undefined) lot.form = dto.form;
    if (dto.status !== undefined) lot.status = dto.status;
    if (dto.grade !== undefined) lot.grade = dto.grade;
    if (dto.cropYear !== undefined) lot.cropYear = dto.cropYear;
    if (dto.variety !== undefined) lot.variety = dto.variety;
    if (dto.processMethod !== undefined) lot.processMethod = dto.processMethod;
    if (dto.region !== undefined) lot.region = dto.region;
    if (dto.woreda !== undefined) lot.woreda = dto.woreda;
    if (dto.kebele !== undefined) lot.kebele = dto.kebele;
    if (dto.moisturePercent !== undefined) {
      lot.moisturePercent =
        dto.moisturePercent === null
          ? null
          : Number(dto.moisturePercent).toFixed(2);
    }
    if (dto.screenSize !== undefined) {
      lot.screenSize = dto.screenSize?.trim() || null;
    }
    if (dto.cuppingScore !== undefined) {
      lot.cuppingScore =
        dto.cuppingScore === null ? null : Number(dto.cuppingScore).toFixed(2);
    }
    if (dto.defectCount !== undefined) lot.defectCount = dto.defectCount;
    if (dto.defectLevel !== undefined) {
      lot.defectLevel = dto.defectLevel?.trim() || null;
    }
    if (dto.notes !== undefined) lot.notes = dto.notes;

    await this.lotRepo.save(lot);
    return this.findOne(id);
  }

  async appendEvent(id: string, dto: AppendLotEventDto, userId?: string) {
    const lot = await this.findOne(id);
    if (lot.status === LotStatus.VOIDED) {
      throw new BadRequestException('Cannot append events to a voided lot');
    }
    if (dto.fromLocationId) await this.assertLocation(dto.fromLocationId);
    if (dto.toLocationId) await this.assertLocation(dto.toLocationId);

    const eventType = dto.eventType as LotEventType;

    await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);

      if (eventType === LotEventType.QC_HELD) {
        lot.status = LotStatus.HOLD;
      }
      if (
        eventType === LotEventType.QC_RELEASED &&
        lot.status === LotStatus.HOLD
      ) {
        lot.status = LotStatus.ACTIVE;
      }
      if (dto.toLocationId) {
        lot.locationId = dto.toLocationId;
      }
      if (
        eventType === LotEventType.ROASTED &&
        lot.form !== CoffeeForm.ROASTED
      ) {
        lot.form = CoffeeForm.ROASTED;
      }
      if (eventType === LotEventType.PACKAGED) {
        lot.form = CoffeeForm.PACKAGED;
      }

      await lotRepo.save(lot);
      await eventRepo.save(
        eventRepo.create({
          lotId: lot.id,
          eventType,
          quantity:
            dto.quantity !== undefined ? dto.quantity.toFixed(3) : null,
          fromLocationId: dto.fromLocationId ?? null,
          toLocationId: dto.toLocationId ?? null,
          notes: dto.notes ?? null,
          createdById: userId ?? null,
        }),
      );
    });

    return this.findOne(id);
  }

  async split(id: string, dto: SplitLotDto, userId?: string) {
    const parent = await this.findOne(id);
    if (parent.status !== LotStatus.ACTIVE) {
      throw new BadRequestException('Only active lots can be split');
    }
    const parentQty = parseFloat(parent.quantity);
    if (dto.quantity >= parentQty) {
      throw new BadRequestException(
        'Split quantity must be less than the parent lot quantity',
      );
    }
    if (dto.locationId) await this.assertLocation(dto.locationId);

    const childCode = dto.newCode?.trim() || (await this.nextLotCode('SPL'));
    await this.assertCodeUnique(childCode);

    const childId = await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);

      const remaining = (parentQty - dto.quantity).toFixed(3);
      parent.quantity = remaining;
      await lotRepo.save(parent);

      const child = await lotRepo.save(
        lotRepo.create({
          code: childCode,
          itemId: parent.itemId,
          locationId: dto.locationId ?? parent.locationId,
          form: parent.form,
          grade: parent.grade,
          cropYear: parent.cropYear,
          variety: parent.variety,
          processMethod: parent.processMethod,
          region: parent.region,
          woreda: parent.woreda,
          kebele: parent.kebele,
          moisturePercent: parent.moisturePercent,
          quantity: dto.quantity.toFixed(3),
          status: LotStatus.ACTIVE,
          parentLotId: parent.id,
          notes: dto.notes ?? `Split from ${parent.code}`,
          createdById: userId ?? null,
        }),
      );

      await eventRepo.save([
        eventRepo.create({
          lotId: parent.id,
          eventType: LotEventType.SPLIT,
          quantity: dto.quantity.toFixed(3),
          relatedLotId: child.id,
          notes: dto.notes ?? `Split ${dto.quantity} kg to ${child.code}`,
          createdById: userId ?? null,
          metadata: { childCode: child.code, remaining },
        }),
        eventRepo.create({
          lotId: child.id,
          eventType: LotEventType.CREATED,
          quantity: child.quantity,
          relatedLotId: parent.id,
          toLocationId: child.locationId,
          notes: `Created by split from ${parent.code}`,
          createdById: userId ?? null,
          metadata: { parentCode: parent.code },
        }),
      ]);

      return child.id;
    });

    return {
      parent: await this.findOne(id),
      child: await this.findOne(childId),
    };
  }

  async merge(targetId: string, dto: MergeLotsDto, userId?: string) {
    if (targetId === dto.sourceLotId) {
      throw new BadRequestException('Cannot merge a lot into itself');
    }
    const target = await this.findOne(targetId);
    const source = await this.findOne(dto.sourceLotId);

    if (target.status !== LotStatus.ACTIVE || source.status !== LotStatus.ACTIVE) {
      throw new BadRequestException('Only active lots can be merged');
    }
    if (target.form !== source.form) {
      throw new BadRequestException('Lots must share the same coffee form');
    }

    await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);

      const mergedQty = (
        parseFloat(target.quantity) + parseFloat(source.quantity)
      ).toFixed(3);
      const sourceQty = source.quantity;

      target.quantity = mergedQty;
      await lotRepo.save(target);

      source.quantity = '0.000';
      source.status = LotStatus.VOIDED;
      source.notes = [
        source.notes,
        `Merged into ${target.code}`,
      ]
        .filter(Boolean)
        .join(' · ');
      await lotRepo.save(source);

      await eventRepo.save([
        eventRepo.create({
          lotId: target.id,
          eventType: LotEventType.MERGED,
          quantity: sourceQty,
          relatedLotId: source.id,
          notes: dto.notes ?? `Merged ${source.code} (+${sourceQty} kg)`,
          createdById: userId ?? null,
          metadata: { sourceCode: source.code, quantityAfter: mergedQty },
        }),
        eventRepo.create({
          lotId: source.id,
          eventType: LotEventType.VOIDED,
          quantity: sourceQty,
          relatedLotId: target.id,
          notes: dto.notes ?? `Merged into ${target.code}`,
          createdById: userId ?? null,
        }),
      ]);
    });

    return this.findOne(targetId);
  }

  /**
   * Super Admin: permanently remove the lot (and cascaded events) when unused.
   * Other roles: soft-void (status VOIDED).
   */
  async void(id: string, actor?: DeleteActor) {
    const userId = actor?.userId ?? undefined;
    const hard = this.deletePolicy.canHardDelete(actor);
    const lot = await this.findOne(id);

    if (hard) {
      try {
        await this.lotRepo.remove(lot);
      } catch {
        throw new ConflictException(
          'Cannot permanently delete this lot while purchases, sales, stock, or process runs still reference it. Void it instead.',
        );
      }
      return { id, deleted: true, mode: 'hard' as const };
    }

    if (lot.status === LotStatus.VOIDED) {
      throw new BadRequestException('Lot is already voided');
    }

    await this.dataSource.transaction(async (manager) => {
      const lotRepo = manager.getRepository(Lot);
      const eventRepo = manager.getRepository(LotEvent);
      lot.status = LotStatus.VOIDED;
      await lotRepo.save(lot);
      await eventRepo.save(
        eventRepo.create({
          lotId: lot.id,
          eventType: LotEventType.VOIDED,
          quantity: lot.quantity,
          notes: 'Lot voided',
          createdById: userId ?? null,
        }),
      );
    });

    return this.findOne(id);
  }

  /**
   * Advance grade / quality lifecycle:
   * Received → Sample Tested → Graded → Accepted / Rejected → Processed → Final Grade
   */
  async advanceQc(id: string, dto: AdvanceLotQcDto, userId?: string) {
    const lot = await this.findOne(id);
    if (lot.status === LotStatus.VOIDED) {
      throw new BadRequestException('Cannot grade a voided lot');
    }

    const phase = dto.qcPhase;
    if (phase === LotQcPhase.REJECTED && !dto.rejectReason) {
      throw new BadRequestException('rejectReason required when marking REJECTED');
    }

    lot.qcPhase = phase;
    if (dto.grade !== undefined) lot.grade = dto.grade;
    if (dto.moisturePercent !== undefined) {
      lot.moisturePercent = dto.moisturePercent.toFixed(2);
    }
    if (dto.screenSize !== undefined) lot.screenSize = dto.screenSize;
    if (dto.cuppingScore !== undefined) {
      lot.cuppingScore = dto.cuppingScore.toFixed(2);
    }
    if (dto.defectCount !== undefined) lot.defectCount = dto.defectCount;
    if (dto.defectLevel !== undefined) lot.defectLevel = dto.defectLevel;
    if (dto.rejectReason !== undefined) lot.rejectReason = dto.rejectReason;
    if (dto.rejectAction !== undefined) lot.rejectAction = dto.rejectAction;
    lot.inspectorId = userId ?? lot.inspectorId;
    lot.inspectedAt = new Date();

    if (phase === LotQcPhase.REJECTED) {
      lot.status = LotStatus.HOLD;
      lot.form = lot.form === CoffeeForm.REJECT ? lot.form : lot.form;
      // Keep coffee in inventory; mark as reject form only when explicitly rejected product
      if (lot.form !== CoffeeForm.REJECT) {
        // stay as current form but HOLD + REJECTED phase — user can move to reject lot via receiving
      }
    } else if (
      phase === LotQcPhase.ACCEPTED ||
      phase === LotQcPhase.FINAL_GRADE ||
      phase === LotQcPhase.PROCESSED
    ) {
      if (lot.status === LotStatus.HOLD && lot.form !== CoffeeForm.REJECT) {
        lot.status = LotStatus.ACTIVE;
      }
    }

    await this.lotRepo.save(lot);

    const eventMap: Partial<Record<LotQcPhase, LotEventType>> = {
      [LotQcPhase.SAMPLE_TESTED]: LotEventType.SAMPLE_TESTED,
      [LotQcPhase.GRADED]: LotEventType.GRADED,
      [LotQcPhase.ACCEPTED]: LotEventType.QC_RELEASED,
      [LotQcPhase.REJECTED]: LotEventType.QC_HELD,
      [LotQcPhase.FINAL_GRADE]: LotEventType.FINAL_GRADED,
      [LotQcPhase.PROCESSED]: LotEventType.PROCESS_COMPLETED,
      [LotQcPhase.RECEIVED]: LotEventType.COLLECTED,
    };

    await this.eventRepo.save(
      this.eventRepo.create({
        lotId: lot.id,
        eventType: eventMap[phase] ?? LotEventType.GRADED,
        quantity: lot.quantity,
        notes:
          dto.notes ??
          `QC phase → ${phase}${dto.grade ? ` · grade ${dto.grade}` : ''}`,
        createdById: userId ?? null,
        metadata: {
          qcPhase: phase,
          grade: dto.grade ?? null,
          moisturePercent: dto.moisturePercent ?? null,
          screenSize: dto.screenSize ?? null,
          cuppingScore: dto.cuppingScore ?? null,
          defectCount: dto.defectCount ?? null,
          defectLevel: dto.defectLevel ?? null,
          rejectReason: dto.rejectReason ?? null,
          rejectAction: dto.rejectAction ?? null,
        },
      }),
    );

    return this.findOne(id);
  }

  /**
   * Store an ECTA certificate and/or manual lab scores on the lot.
   * Warehouse cupping scores stay on the lot's own grade/moisture fields.
   */
  async saveEcta(
    id: string,
    dto: {
      certificateNumber?: string;
      testedAt?: string;
      grade?: string;
      moisturePercent?: number;
      cuppingScore?: number;
      notes?: string;
    },
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    const lot = await this.findOne(id);
    if (dto.certificateNumber !== undefined) {
      lot.ectaCertificateNumber = dto.certificateNumber.trim() || null;
    }
    if (dto.testedAt !== undefined) lot.ectaTestedAt = dto.testedAt || null;
    if (dto.grade !== undefined) lot.ectaGrade = dto.grade.trim() || null;
    if (dto.moisturePercent !== undefined) {
      lot.ectaMoisturePercent = Number(dto.moisturePercent).toFixed(2);
    }
    if (dto.cuppingScore !== undefined) {
      lot.ectaCuppingScore = Number(dto.cuppingScore).toFixed(2);
    }
    if (dto.notes !== undefined) lot.ectaNotes = dto.notes.trim() || null;

    if (file) {
      const allowed = new Set([
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
      ]);
      if (!allowed.has(file.mimetype)) {
        throw new BadRequestException('ECTA document must be a PDF or image');
      }
      if (file.size > 10 * 1024 * 1024) {
        throw new BadRequestException('ECTA document must be 10MB or smaller');
      }
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = /^\.(pdf|jpe?g|png|webp)$/.test(ext)
        ? ext
        : file.mimetype === 'application/pdf'
          ? '.pdf'
          : '.bin';
      const storageKey = `${id}/${randomUUID()}${safeExt}`;
      const dir = path.join(process.cwd(), 'uploads', 'lots', 'ecta', id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        path.join(process.cwd(), 'uploads', 'lots', 'ecta', storageKey),
        file.buffer,
      );
      lot.ectaDocumentStorageKey = storageKey;
      lot.ectaDocumentOriginalName = file.originalname.slice(0, 255);
      lot.ectaDocumentMimeType = file.mimetype;
    }

    await this.lotRepo.save(lot);
    return this.findOne(id);
  }

  async downloadEctaDocument(id: string) {
    const lot = await this.findOne(id);
    if (!lot.ectaDocumentStorageKey) {
      throw new NotFoundException('ECTA document not found');
    }
    const abs = path.join(
      process.cwd(),
      'uploads',
      'lots',
      'ecta',
      lot.ectaDocumentStorageKey,
    );
    if (!existsSync(abs)) throw new NotFoundException('File missing on disk');
    return {
      file: new StreamableFile(createReadStream(abs)),
      mimeType: lot.ectaDocumentMimeType ?? 'application/octet-stream',
      originalName: lot.ectaDocumentOriginalName ?? 'ecta-result.pdf',
    };
  }

  private async resolveCatalogItem(dto: CreateLotDto): Promise<string | null> {
    if (dto.itemId) {
      await this.assertItem(dto.itemId);
      return dto.itemId;
    }
    const description = dto.itemDescription?.trim();
    if (!description) return null;
    const sku = dto.itemSku?.trim() || null;
    if (sku) {
      const existing = await this.itemRepo.findOne({ where: { sku } });
      if (existing) return existing.id;
    }
    const created = await this.itemRepo.save(
      this.itemRepo.create({
        description,
        sku,
        unit: 'kg',
      }),
    );
    return created.id;
  }

  private async nextLotCode(prefix = 'LOT'): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.lotRepo.count();
    return `${prefix}-${year}-${String(count + 1).padStart(4, '0')}`;
  }

  private async assertCodeUnique(code: string) {
    const existing = await this.lotRepo.findOne({ where: { code } });
    if (existing) {
      throw new BadRequestException(`Lot code ${code} already exists`);
    }
  }

  private async assertLocation(id: string) {
    const loc = await this.locationRepo.findOne({ where: { id } });
    if (!loc) throw new BadRequestException('Location not found');
  }

  private async assertItem(id: string) {
    const item = await this.itemRepo.findOne({ where: { id } });
    if (!item) throw new BadRequestException('Item not found');
  }
}
