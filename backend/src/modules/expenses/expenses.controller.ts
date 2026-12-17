import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('Expenses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post('groups/:groupId/expenses')
  @ApiOperation({ summary: 'Create a new expense in a group' })
  async createExpense(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() dto: CreateExpenseDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.expensesService.createExpense(groupId, dto, userId);
  }

  @Get('groups/:groupId/expenses')
  @ApiOperation({ summary: 'List expenses in a group' })
  @ApiQuery({ name: 'includeDeleted', required: false, type: Boolean })
  async listGroupExpenses(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Query('includeDeleted') includeDeleted?: string,
    @CurrentUser('id') userId?: string,
  ) {
    const includeDel = includeDeleted === 'true';
    return this.expensesService.listGroupExpenses(
      groupId,
      userId!,
      includeDel,
    );
  }

  @Get('expenses/:id')
  @ApiOperation({ summary: 'Get expense details including audit trail' })
  async getExpenseDetails(
    @Param('id', ParseUUIDPipe) expenseId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.expensesService.getExpenseDetails(expenseId, userId);
  }

  @Patch('expenses/:id')
  @ApiOperation({ summary: 'Edit an existing expense and recalculate splits' })
  async updateExpense(
    @Param('id', ParseUUIDPipe) expenseId: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.expensesService.updateExpense(expenseId, dto, userId);
  }

  @Delete('expenses/:id')
  @ApiOperation({ summary: 'Soft-delete an expense with audit log' })
  async deleteExpense(
    @Param('id', ParseUUIDPipe) expenseId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.expensesService.deleteExpense(expenseId, userId);
  }
}
