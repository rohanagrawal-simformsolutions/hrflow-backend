import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class CancelLeaveRequestDto {
  @ApiPropertyOptional({ description: 'Optional comment for cancellation' })
  @IsOptional()
  @IsString()
  comment?: string;
}
