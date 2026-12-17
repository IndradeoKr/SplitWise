import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateSettlementDto {
  @ApiProperty({ example: '00000000-0000-4000-8000-000000000002' })
  @IsUUID()
  paidBy: string;

  @ApiProperty({ example: '00000000-0000-4000-8000-000000000001' })
  @IsUUID()
  paidTo: string;

  @ApiProperty({ example: '300.00' })
  @IsString()
  @IsNotEmpty()
  amount: string;

  @ApiPropertyOptional({ example: 'settle-goa-trip-001' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;

  @ApiPropertyOptional({ example: 'UPI transfer' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}
