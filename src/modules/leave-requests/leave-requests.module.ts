import { Module } from '@nestjs/common';
import { LeaveBalanceModule } from '../leave-balance/leave-balance.module';
import { LeaveTypesModule } from '../leave-types/leave-types.module';
import { EmployeesModule } from '../employees/employees.module';
import { LeaveRequestsController } from './leave-requests.controller';
import { LeaveRequestsService } from './leave-requests.service';
import { InMemoryStore } from '@shared/../store/in-memory.store';

@Module({
  imports: [LeaveBalanceModule, LeaveTypesModule, EmployeesModule],
  providers: [LeaveRequestsService, InMemoryStore],
  controllers: [LeaveRequestsController],
  exports: [LeaveRequestsService],
})
export class LeaveRequestsModule {}
