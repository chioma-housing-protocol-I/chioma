import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum DocumentStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
  EXPIRED = 'EXPIRED',
}

export enum DocumentType {
  LEASE = 'LEASE',
  INSPECTION = 'INSPECTION',
  RECEIPT = 'RECEIPT',
  CONTRACT = 'CONTRACT',
  OTHER = 'OTHER',
}

/**
 * A captured signature. `payloadHash` binds the signature to the document
 * content identifiers at signing time, so any later change to the underlying
 * file is detectable as a hash mismatch.
 */
export interface DocumentSignature {
  signerId: string;
  signedAt: string;
  signatureData: string;
  payloadHash: string;
}

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 20, default: DocumentType.OTHER })
  type: DocumentType;

  @Column({ type: 'varchar', length: 20, default: DocumentStatus.ACTIVE })
  status: DocumentStatus;

  @Column({ type: 'varchar', length: 50, default: 'other' })
  category: string;

  @Column({ name: 'file_key', type: 'varchar', length: 512 })
  fileKey: string;

  @Column({ name: 'file_size', type: 'bigint' })
  fileSize: number;

  @Column({ name: 'file_type', type: 'varchar', length: 128 })
  fileType: string;

  @Column({ name: 'property_id', type: 'varchar', nullable: true })
  propertyId: string | null;

  @Column({ name: 'tenant_id', type: 'varchar', nullable: true })
  tenantId: string | null;

  @Column({ name: 'shared_with', type: 'simple-array', nullable: true })
  sharedWith: string[] | null;

  @Column({ type: 'simple-json', nullable: true })
  signatures: DocumentSignature[] | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
