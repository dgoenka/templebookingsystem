import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { Permission, StaffRole, StaffUserProfile } from '@garba/shared';

/**
 * TypeORM entity representing an authenticated temple staff member (Admin or Volunteer)
 * with explicit permission-based access control (PBAC).
 */
@Entity({ name: 'staff_users' })
export class StaffUserEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  username: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 160, nullable: true })
  email?: string | null;

  @Column({ type: 'varchar', length: 120 })
  fullName: string;

  @Column({ type: 'varchar', length: 255 })
  passwordHash: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  resetTokenHash?: string | null;

  /** Last password change; tokens issued before this instant are revoked. */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  resetTokenExpiresAt?: Date | null;

  @Column({ type: 'varchar', length: 32, default: 'VOLUNTEER' })
  role: StaffRole;

  @Column({ type: 'jsonb', default: [] })
  permissions: Permission[];

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  /**
   * Maps entity to public-safe profile (never exposing `passwordHash`).
   */
  toProfile(): StaffUserProfile {
    return {
      id: this.id,
      username: this.username,
      email: this.email || this.username,
      fullName: this.fullName,
      role: this.role,
      permissions: this.permissions,
    };
  }
}
