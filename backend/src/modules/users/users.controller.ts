import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BalancesService } from '../balances/balances.service';
import { SettlementsService } from '../settlements/settlements.service';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly balancesService: BalancesService,
    private readonly settlementsService: SettlementsService,
  ) {}

  @Get('search')
  @ApiOperation({ summary: 'Search registered users by name or email' })
  @ApiQuery({ name: 'q', required: false, type: String })
  async search(@Query('q') q?: string) {
    return this.usersService.searchUsers(q);
  }

  @Get('me/balances')
  @ApiOperation({ summary: 'Get overall balances across all groups for current user' })
  async getMyBalances(@CurrentUser('id') userId: string) {
    return this.balancesService.getUserOverallBalances(userId);
  }

  @Get('me/settlements')
  @ApiOperation({ summary: 'Get settlement history across all groups for current user' })
  async getMySettlements(@CurrentUser('id') userId: string) {
    return this.settlementsService.getUserSettlements(userId);
  }
}
