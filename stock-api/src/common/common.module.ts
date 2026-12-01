import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../database/entities/user.entity';
import { DeletePolicyService } from './delete-policy.service';
import { PermissionsGuard } from './guards/permissions.guard';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [PermissionsGuard, DeletePolicyService],
  exports: [PermissionsGuard, DeletePolicyService, TypeOrmModule],
})
export class CommonModule {}
