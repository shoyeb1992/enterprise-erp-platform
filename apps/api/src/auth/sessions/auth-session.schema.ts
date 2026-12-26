import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type AuthSessionDocument = HydratedDocument<AuthSession>;

@Schema({
  collection: "auth_sessions",
  timestamps: true,
})
export class AuthSession {
  @Prop({
    required: true,
    index: true,
  })
  userId!: string;

  @Prop({
    required: true,
    unique: true,
  })
  tokenHash!: string;

  @Prop({
    required: true,
    index: true,
  })
  expiresAt!: Date;

  @Prop({
    type: Date,
    default: null,
  })
  revokedAt!: Date | null;

  @Prop({
    type: String,
    default: null,
  })
  replacedBySessionId!: string | null;

  @Prop()
  userAgent?: string;

  @Prop()
  ipAddress?: string;
}

export const AuthSessionSchema = SchemaFactory.createForClass(AuthSession);

AuthSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
