import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { AgentSummary, AiChatReply, AiChatRequest, AiReply, AiStatus, AiTestRequest, ApiListResponse, ApiResponse, AuthUser } from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { SkipWriteLock } from '../../common/data/write-lock.interceptor';
import { list, ok } from '../../common/http/responses';
import { ValidationPipe } from '../../common/validation/validation.pipe';
import { permittedTools } from './agent.policy';
import { AgentRegistry } from './agent.registry';
import { TEST_AGENT } from './agents/test.agent';
import { AiOrchestrator } from './ai.orchestrator';
import { aiChatSchema, aiTestSchema } from './ai.schema';

/**
 * /api/ai/agents and /api/ai/chat: any signed-in user, limited to the agents their permissions allow (checked in the
 * orchestrator). /api/ai/status and /api/ai/test-agent: administrators only (ai:write).
 * Outside the app-wide write queue: these routes store nothing, and a slow answer must not hold up ERP changes.
 */
@Controller('ai')
@SkipWriteLock()
export class AiController {
  constructor(
    private readonly orchestrator: AiOrchestrator,
    private readonly registry: AgentRegistry,
  ) {}

  @Get('agents')
  agents(@CurrentUser() user: AuthUser): ApiListResponse<AgentSummary> {
    return list(
      this.registry.availableTo(user).map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        description: a.description,
        modules: [...a.modules],
        permissionLevel: a.permissionLevel,
        actions: permittedTools(a, user).map((t) => ({ name: t.name, description: t.description, access: t.access })),
      })),
    );
  }

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  async chat(@Body(new ValidationPipe(aiChatSchema, 'create')) body: AiChatRequest, @CurrentUser() user: AuthUser): Promise<ApiResponse<AiChatReply>> {
    return ok(await this.orchestrator.handle(body, user));
  }

  @Get('status')
  @RequirePermissions('ai:write')
  status(): ApiResponse<AiStatus> {
    return ok(this.orchestrator.status());
  }

  @Post('test-agent')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:write')
  async testAgent(@Body(new ValidationPipe(aiTestSchema, 'create')) body: AiTestRequest, @CurrentUser() user: AuthUser): Promise<ApiResponse<AiReply>> {
    return ok(await this.orchestrator.run(TEST_AGENT, body.message, { userId: user.id }));
  }
}
