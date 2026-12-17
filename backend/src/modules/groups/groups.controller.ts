import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { GroupsService } from './groups.service';

@ApiTags('Groups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('groups')
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new expense-sharing group' })
  async createGroup(
    @Body() dto: CreateGroupDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.createGroup(dto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'List groups for current user with net balances' })
  async getMyGroups(@CurrentUser('id') userId: string) {
    return this.groupsService.getMyGroups(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get group details and members' })
  async getGroupById(
    @Param('id', ParseUUIDPipe) groupId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.getGroupById(groupId, userId);
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Add a member to a group by email or userId' })
  async addMember(
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: AddMemberDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.addMember(groupId, dto, userId);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'List members of a group' })
  async getMembers(
    @Param('id', ParseUUIDPipe) groupId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.getGroupMembers(groupId, userId);
  }
}
