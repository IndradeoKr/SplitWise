import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { toUserDto, User, UserDto } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {}

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<User> {
    const user = this.usersRepo.create({
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
    });
    return this.usersRepo.save(user);
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepo.findOne({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('LOWER(user.email) = LOWER(:email)', {
        email: email.trim().toLowerCase(),
      })
      .getOne();
  }

  async searchUsers(query?: string): Promise<UserDto[]> {
    const trimmed = (query || '').trim().toLowerCase();
    if (!trimmed) {
      return [];
    }
    const pattern = `%${trimmed}%`;
    const users = await this.usersRepo
      .createQueryBuilder('user')
      .where('LOWER(user.email) LIKE :pattern OR LOWER(user.name) LIKE :pattern', {
        pattern,
      })
      .orderBy('user.name', 'ASC')
      .take(10)
      .getMany();

    return users.map(toUserDto);
  }
}
