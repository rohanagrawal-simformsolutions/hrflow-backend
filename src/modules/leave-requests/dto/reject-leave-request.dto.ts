import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RejectLeaveRequestDto {
  @ApiProperty({ description: 'Mandatory reason for rejection', minLength: 1 })
  @IsString()
  @MinLength(1)
  reason!: string;
}
