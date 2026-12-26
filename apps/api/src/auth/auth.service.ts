import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { createHash, randomUUID } from "crypto";
import * as bcrypt from "bcrypt";

import { UsersService } from "../users/users.service";
import { LoginDto } from "./dto/login.dto";
import {
  AuthSession,
  AuthSessionDocument,
} from "./sessions/auth-session.schema";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,

    @InjectModel(AuthSession.name)
    private readonly authSessionModel: Model<AuthSessionDocument>,
  ) {}

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  async login(
    loginDto: LoginDto,
    metadata?: { userAgent?: string; ipAddress?: string },
  ) {
    const { usernameOrEmail, password } = loginDto;

    const user = usernameOrEmail.includes("@")
      ? await this.usersService.findByEmail(usernameOrEmail)
      : await this.usersService.findByUsername(usernameOrEmail);

    if (!user) {
      throw new UnauthorizedException("Invalid username/email or password");
    }

    if (user.user_status !== "1") {
      throw new UnauthorizedException("User account is inactive");
    }

    const normalizedHash = user.password.replace(/^\$2y\$/, "$2b$");
    const isPasswordValid = await bcrypt.compare(password, normalizedHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid username/email or password");
    }

    const payload = {
      sub: user._id.toString(),
      username: user.username,
      role: user.user_role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    const refreshSecret = this.configService.get<string>("JWT_REFRESH_SECRET");

    if (!refreshSecret) {
      throw new Error("JWT_REFRESH_SECRET is not configured");
    }

    const sessionId = randomUUID();

    const refreshToken = await this.jwtService.signAsync(
      {
        ...payload,
        jti: sessionId,
      },
      {
        secret: refreshSecret,
        expiresIn: "7d",
      },
    );

    await this.authSessionModel.create({
      userId: user._id.toString(),
      tokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      userAgent: metadata?.userAgent,
      ipAddress: metadata?.ipAddress,
    });

    return {
      success: true,
      message: "Login successful",
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user._id.toString(),
          name: user.name,
          username: user.username,
          email: user.email,
          role: user.user_role,
        },
      },
    };
  }

  async refresh(
    refreshToken: string,
    metadata?: { userAgent?: string; ipAddress?: string },
  ) {
    const refreshSecret = this.configService.get<string>("JWT_REFRESH_SECRET");

    if (!refreshSecret || !refreshToken) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    let payload: {
      sub: string;
      username: string;
      role: string;
      jti: string;
    };

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException("Invalid or expired refresh token");
    }

    if (!payload.sub || !payload.username || !payload.jti) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const tokenHash = this.hashToken(refreshToken);

    const session = await this.authSessionModel.findOne({ tokenHash });

    if (!session) {
      throw new UnauthorizedException("Session not found");
    }

    const now = new Date();

    // Reuse of an already revoked token: revoke all sessions for this user.
    if (session.revokedAt) {
      await this.authSessionModel.updateMany(
        { userId: payload.sub, revokedAt: null },
        { $set: { revokedAt: now } },
      );

      throw new UnauthorizedException("Refresh token reuse detected");
    }

    if (session.expiresAt <= now) {
      throw new UnauthorizedException("Refresh token expired");
    }

    // Confirm the user account is still active.
    const user = await this.usersService.findByUsername(payload.username);

    if (!user || user.user_status !== "1") {
      throw new UnauthorizedException("User account is inactive");
    }

    // Atomically revoke the old session to prevent parallel reuse.
    const revokedSession = await this.authSessionModel.findOneAndUpdate(
      {
        _id: session._id,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { revokedAt: now } },
      { new: true },
    );

    if (!revokedSession) {
      throw new UnauthorizedException("Refresh token already used");
    }

    const newSessionId = randomUUID();

    const newRefreshToken = await this.jwtService.signAsync(
      {
        sub: payload.sub,
        username: payload.username,
        role: payload.role,
        jti: newSessionId,
      },
      {
        secret: refreshSecret,
        expiresIn: "7d",
      },
    );

    const newSession = await this.authSessionModel.create({
      userId: payload.sub,
      tokenHash: this.hashToken(newRefreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      userAgent: metadata?.userAgent,
      ipAddress: metadata?.ipAddress,
    });

    await this.authSessionModel.updateOne(
      { _id: revokedSession._id },
      { $set: { replacedBySessionId: newSession._id.toString() } },
    );

    const accessToken = await this.jwtService.signAsync({
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
    });

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) {
      return {
        success: true,
        message: "Logged out successfully",
      };
    }

    const tokenHash = this.hashToken(refreshToken);

    await this.authSessionModel.updateOne(
      {
        tokenHash,
        revokedAt: null,
      },
      {
        $set: { revokedAt: new Date() },
      },
    );

    return {
      success: true,
      message: "Logged out successfully",
    };
  }
}
