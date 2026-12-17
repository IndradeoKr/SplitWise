import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { BalancesService } from '../balances/balances.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { toUserDto, User } from '../users/entities/user.entity';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { GroupMember } from './entities/group-member.entity';
import { Group } from './entities/group.entity';

@Injectable()
export class GroupsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(GroupMember)
    private readonly memberRepo: Repository<GroupMember>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly balancesService: BalancesService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createGroup(dto: CreateGroupDto, creatorId: string) {
    const currency = (dto.currency || 'INR').trim().toUpperCase();
    const name = dto.name.trim();

    const savedGroupId = await this.dataSource.transaction(async (manager) => {
      const groupRepository = manager.getRepository(Group);
      const memberRepository = manager.getRepository(GroupMember);

      const group = groupRepository.create({
        name,
        currency,
        createdBy: creatorId,
      });
      const savedGroup = await groupRepository.save(group);

      const creatorMembership = memberRepository.create({
        groupId: savedGroup.id,
        userId: creatorId,
      });
      await memberRepository.save(creatorMembership);

      return savedGroup.id;
    });

    return this.getGroupById(savedGroupId, creatorId);
  }

  async getMyGroups(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { userId },
      relations: ['group'],
    });

    const sortedGroups = memberships
      .map((m) => m.group)
      .filter((g): g is Group => Boolean(g))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const results = await Promise.all(
      sortedGroups.map(async (group) => {
        const [memberCount, myNetBalance] = await Promise.all([
          this.memberRepo.count({ where: { groupId: group.id } }),
          this.balancesService.getUserNetBalanceInGroup(group.id, userId),
        ]);

        return {
          id: group.id,
          name: group.name,
          currency: group.currency,
          createdBy: group.createdBy,
          createdAt: group.createdAt,
          memberCount,
          myNetBalance,
        };
      }),
    );

    return results;
  }

  async getGroupById(groupId: string, requesterId: string) {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const members = await this.memberRepo.find({
      where: { groupId },
      relations: ['user'],
      order: { joinedAt: 'ASC' },
    });

    const isMember = members.some((m) => m.userId === requesterId);
    if (!isMember) {
      throw new ForbiddenException('You are not a member of this group');
    }

    return {
      id: group.id,
      name: group.name,
      currency: group.currency,
      createdBy: group.createdBy,
      createdAt: group.createdAt,
      members: members.map((m) => ({
        id: m.id,
        groupId: m.groupId,
        userId: m.userId,
        joinedAt: m.joinedAt,
        user: toUserDto(m.user),
      })),
    };
  }

  async addMember(groupId: string, dto: AddMemberDto, requesterId: string) {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const requesterMembership = await this.memberRepo.findOne({
      where: { groupId, userId: requesterId },
    });
    if (!requesterMembership) {
      throw new ForbiddenException('You are not a member of this group');
    }

    if (!dto.email && !dto.userId) {
      throw new BadRequestException('Either email or userId must be provided');
    }

    let targetUser: User | null = null;
    if (dto.userId) {
      targetUser = await this.userRepo.findOne({ where: { id: dto.userId } });
      if (
        targetUser &&
        dto.email &&
        targetUser.email.toLowerCase() !== dto.email.trim().toLowerCase()
      ) {
        throw new BadRequestException(
          'Provided userId and email do not belong to the same user',
        );
      }
    } else if (dto.email) {
      targetUser = await this.userRepo.findOne({
        where: { email: dto.email.trim().toLowerCase() },
      });
    }

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const existingMembership = await this.memberRepo.findOne({
      where: { groupId, userId: targetUser.id },
    });
    if (existingMembership) {
      throw new ConflictException('User is already a member of this group');
    }

    const savedMember = await this.dataSource.transaction(async (manager) => {
      const memberRepository = manager.getRepository(GroupMember);
      const entity = memberRepository.create({
        groupId,
        userId: targetUser!.id,
      });
      const saved = await memberRepository.save(entity);

      await this.notificationsService.createNotification(
        {
          userId: targetUser!.id,
          groupId: group.id,
          type: NotificationType.GROUP_ADDED,
          title: 'Added to group',
          message: `You were added to "${group.name}"`,
          metadata: {
            groupId: group.id,
            groupName: group.name,
            addedBy: requesterId,
          },
        },
        manager,
      );

      return saved;
    });

    return {
      id: savedMember.id,
      groupId: savedMember.groupId,
      userId: savedMember.userId,
      joinedAt: savedMember.joinedAt,
      user: toUserDto(targetUser),
    };
  }

  async getGroupMembers(groupId: string, requesterId: string) {
    const groupDetail = await this.getGroupById(groupId, requesterId);
    return groupDetail.members;
  }
}
