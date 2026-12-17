import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateSettlementDto } from './dto/create-settlement.dto';
import { SettlementsService } from './settlements.service';

@ApiTags('Settlements')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('groups/:groupId/settlements')
export class SettlementsController {
  constructor(private readonly settlementsService: SettlementsService) {}

  @Post()
  @ApiOperation({ summary: 'Record a debt settlement repayment in a group' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Optional idempotency key to prevent duplicate settlement submissions',
  })
  async createSettlement(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: CreateSettlementDto,
    @CurrentUser('id') userId: string,
    @Headers('idempotency-key') headerIdempotencyKey?: string,
  ) {
    return this.settlementsService.createSettlement(
      groupId,
      dto,
      userId,
      headerIdempotencyKey,
    );
  }

  @Get()
  @ApiOperation({ summary: 'List settlement history for a group' })
  async listSettlements(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.settlementsService.listGroupSettlements(groupId, userId);
  }
}
