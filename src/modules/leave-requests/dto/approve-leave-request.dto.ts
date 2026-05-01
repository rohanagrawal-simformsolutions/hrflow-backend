import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class ApproveLeaveRequestDto {
  @ApiPropertyOptional({ description: 'Optional comments for approval' })
  @IsOptional()
  @IsString()
  comments?: string;
}
