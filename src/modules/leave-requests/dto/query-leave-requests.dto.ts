import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { LeaveRequestStatus } from '@shared/interfaces/leave-request.interface';

export class QueryLeaveRequestsDto {
  @ApiPropertyOptional({ description: 'Filter by employee ID' })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ description: 'Filter by department ID' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({
    description: 'Filter by request status',
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
  })
  @IsOptional()
  @IsEnum(['pending', 'approved', 'rejected', 'cancelled'])
  status?: LeaveRequestStatus;

  @ApiPropertyOptional({
    description: 'Filter from date (ISO format)',
    example: '2026-05-01',
  })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({
    description: 'Filter to date (ISO format)',
    example: '2026-05-31',
  })
  @IsOptional()
  @IsDateString()
  toDate?: string;
}
