import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  Notification,
  NotificationType,
} from './entities/notification.entity';

export interface CreateNotificationInput {
  userId: string;
  groupId?: string | null;
  type: NotificationType | string;
  title: string;
  message: string;
  metadata?: Record<string, any> | null;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
  ) {}

  async createNotification(
    input: CreateNotificationInput,
    manager?: EntityManager,
  ): Promise<Notification> {
    const repo = manager
      ? manager.getRepository(Notification)
      : this.notificationRepo;
    const entity = repo.create({
      userId: input.userId,
      groupId: input.groupId ?? null,
      type: input.type,
      title: input.title,
      message: input.message,
      metadata: input.metadata ?? null,
      isRead: false,
    });
    return repo.save(entity);
  }

  async createMany(
    inputs: CreateNotificationInput[],
    manager?: EntityManager,
  ): Promise<Notification[]> {
    if (!inputs.length) {
      return [];
    }
    const repo = manager
      ? manager.getRepository(Notification)
      : this.notificationRepo;
    const entities = inputs.map((input) =>
      repo.create({
        userId: input.userId,
        groupId: input.groupId ?? null,
        type: input.type,
        title: input.title,
        message: input.message,
        metadata: input.metadata ?? null,
        isRead: false,
      }),
    );
    return repo.save(entities);
  }

  async listForUser(userId: string) {
    const [items, unreadCount] = await Promise.all([
      this.notificationRepo.find({
        where: { userId },
        order: { createdAt: 'DESC' },
        take: 50,
      }),
      this.notificationRepo.count({
        where: { userId, isRead: false },
      }),
    ]);

    return {
      unreadCount,
      items,
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    const notification = await this.notificationRepo.findOne({
      where: { id: notificationId, userId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    if (!notification.isRead) {
      notification.isRead = true;
      await this.notificationRepo.save(notification);
    }
    return notification;
  }

  async markAllAsRead(userId: string): Promise<{ updated: number }> {
    const unread = await this.notificationRepo.find({
      where: { userId, isRead: false },
    });
    if (unread.length === 0) {
      return { updated: 0 };
    }
    for (const item of unread) {
      item.isRead = true;
    }
    await this.notificationRepo.save(unread);
    return { updated: unread.length };
  }
}
