import {
  Controller,
  Get,
  NotFoundException,
  Req,
  UseGuards,
} from "@nestjs/common";

import type { FastifyRequest } from "fastify";

import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

interface AuthenticatedRequest extends FastifyRequest {
  user: {
    userId: string;
    username: string;
    email?: string;
    role?: string;
  };
}

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("test")
  async testUser(@Req() req: AuthenticatedRequest) {
    const user = await this.usersService.findById(req.user.userId);

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return {
      success: true,
      data: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        user_role: user.user_role,
        user_status: user.user_status,
        fms_user_right: user.fms_user_right,
      },
    };
  }
}
