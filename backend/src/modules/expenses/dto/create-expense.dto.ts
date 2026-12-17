import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SplitType } from '../entities/expense.entity';

export class ExpenseParticipantDto {
  @ApiProperty({ example: '00000000-0000-4000-8000-000000000001' })
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({ example: '300.00' })
  @IsOptional()
  @IsString()
  amount?: string;

  @ApiPropertyOptional({ example: 33.34 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  percentage?: number;
}

export class CreateExpenseDto {
  @ApiProperty({ example: 'Dinner at Beach Shack' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiProperty({ example: '900.00' })
  @IsString()
  @IsNotEmpty()
  amount: string;

  @ApiProperty({ example: '00000000-0000-4000-8000-000000000001' })
  @IsUUID()
  paidBy: string;

  @ApiProperty({ enum: SplitType, example: SplitType.EQUAL })
  @IsEnum(SplitType)
  splitType: SplitType;

  @ApiProperty({ type: [ExpenseParticipantDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExpenseParticipantDto)
  participants: ExpenseParticipantDto[];
}
