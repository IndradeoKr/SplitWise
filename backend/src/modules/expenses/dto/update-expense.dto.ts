import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { SplitType } from '../entities/expense.entity';
import { ExpenseParticipantDto } from './create-expense.dto';

export class UpdateExpenseDto {
  @ApiPropertyOptional({ example: 'Updated Dinner' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description?: string;

  @ApiPropertyOptional({ example: '1200.00' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  amount?: string;

  @ApiPropertyOptional({ example: '00000000-0000-4000-8000-000000000001' })
  @IsOptional()
  @IsUUID()
  paidBy?: string;

  @ApiPropertyOptional({ enum: SplitType })
  @IsOptional()
  @IsEnum(SplitType)
  splitType?: SplitType;

  @ApiPropertyOptional({ type: [ExpenseParticipantDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExpenseParticipantDto)
  participants?: ExpenseParticipantDto[];
}
