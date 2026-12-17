import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, AuthUser, DemoAccount, DemoLoginRequest, LoginRequest, LoginResponse } from '@erp/shared-types';
import { list, ok } from '../common/http/responses';
import { ValidationPipe } from '../common/validation/validation.pipe';
import { CurrentUser, Public } from './auth.decorators';
import { demoLoginSchema, loginSchema } from './auth.schemas';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body(new ValidationPipe(loginSchema, 'create')) body: LoginRequest): Promise<ApiResponse<LoginResponse>> {
    return ok(await this.auth.login(body.email, body.password));
  }

  @Public()
  @Post('demo-login')
  @HttpCode(HttpStatus.OK)
  async demoLogin(
    @Body(new ValidationPipe(demoLoginSchema, 'create')) body: DemoLoginRequest,
  ): Promise<ApiResponse<LoginResponse>> {
    return ok(await this.auth.demoLogin(body.userId));
  }

  @Public()
  @Get('demo-accounts')
  async demoAccounts(): Promise<ApiListResponse<DemoAccount>> {
    return list(await this.auth.demoAccounts());
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): ApiResponse<AuthUser> {
    return ok(user);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Req() request: AuthenticatedRequest): void {
    this.auth.logout(request.token);
  }
}
