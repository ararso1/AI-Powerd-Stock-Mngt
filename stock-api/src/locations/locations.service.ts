import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DeleteActor,
  DeletePolicyService,
} from '../common/delete-policy.service';
import { LocationType } from '../common/enums';
import {
  applyIlikeSearch,
  paginatedQueryBuilder,
} from '../common/utils/query.util';
import { Location } from '../database/entities/location.entity';
import { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';
import { LocationListQueryDto } from './dto/location-list-query.dto';

@Injectable()
export class LocationsService {
  constructor(
    @InjectRepository(Location)
    private readonly locationRepo: Repository<Location>,
    private readonly deletePolicy: DeletePolicyService,
  ) {}

  findAll(query: LocationListQueryDto) {
    const qb = this.locationRepo
      .createQueryBuilder('location')
      .orderBy('location.name', 'ASC');

    if (query.type) {
      qb.andWhere('location.type = :type', { type: query.type });
    }
    if (query.includeInactive !== 'true') {
      qb.andWhere('location.is_active = true');
    }
    applyIlikeSearch(qb, query.search, ['location.name']);

    return paginatedQueryBuilder(qb, query.page, query.limit);
  }

  async findOne(id: string) {
    const loc = await this.locationRepo.findOne({ where: { id } });
    if (!loc) throw new NotFoundException('Location not found');
    return loc;
  }

  create(dto: CreateLocationDto) {
    return this.locationRepo.save(this.locationRepo.create(dto));
  }

  async update(id: string, dto: UpdateLocationDto) {
    const loc = await this.findOne(id);
    Object.assign(loc, dto);
    return this.locationRepo.save(loc);
  }

  async remove(id: string, actor?: DeleteActor) {
    const loc = await this.findOne(id);
    if (this.deletePolicy.canHardDelete(actor)) {
      try {
        await this.locationRepo.remove(loc);
      } catch {
        throw new ConflictException(
          'Cannot permanently delete this location while stock or documents still reference it. Clear linked records first, or deactivate instead.',
        );
      }
      return { id, deleted: true, mode: 'hard' as const };
    }
    loc.isActive = false;
    await this.locationRepo.save(loc);
    return { id: loc.id, deleted: true, mode: 'soft' as const };
  }
}
