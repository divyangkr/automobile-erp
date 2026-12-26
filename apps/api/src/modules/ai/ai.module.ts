import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { AgentRegistry } from './agent.registry';
import { AI_AGENTS, ERP_AGENTS } from './agents';
import { aiConfig } from './ai.config';
import { AiController } from './ai.controller';
import { AiOrchestrator } from './ai.orchestrator';
import { FollowUpReader } from './follow-up-reader';
import { AI_PROVIDER, type AiProvider } from './providers/ai-provider';
import { ConversationContacts } from './conversations/conversation.contacts';
import { ConversationController } from './conversations/conversation.controller';
import { CONVERSATION_SETTINGS, ConversationService } from './conversations/conversation.service';
import { CONVERSATION_STORE, JsonConversationStore } from './conversations/conversation.store';
import { CrmModule } from '../crm/crm.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { EmployeesModule } from '../employees/employees.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { RegistrationsModule } from '../registrations/registrations.module';
import { SalesModule } from '../sales/sales.module';
import { ACTION_RUNNER } from './tools/action-runner';
import { ErpActions } from './tools/erp-actions';
import { DealActions } from './tools/deal-actions';
import { RegistrationSteps } from './tools/registration-steps';
import { ErpLookups } from './tools/erp-lookups';
import { CustomerLookups } from './tools/customer-lookups';
import { CustomerMessenger } from './tools/customer-messenger';
import { TOOL_RUNNER } from './tools/tool-runner';
import { ClaudeProvider } from './providers/claude.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { FounderKnowledge } from './knowledge/founder-knowledge.service';
import { FounderNotesController } from './knowledge/founder-notes.controller';
import { FounderNotesRepository } from './knowledge/founder-notes.repository';

/**
 * AI: a provider interface, the OpenAI (default) and Claude providers on their official SDKs, the agent registry
 * (agents/index.ts), permission policy and router, the orchestrator, and the AI-1 test agent. Keys stay in the API. Conversations (AI-3) are stored behind ConversationStore, in JSON for now, and link to CRM
 * customers and leads read-only. Lookups (tools/erp-lookups.ts) read through the other modules' services. Business modules do not depend on this module.
 */
@Module({
  imports: [ConfigModule.forFeature(aiConfig), CrmModule, SalesModule, InventoryModule, FinanceModule, RegistrationsModule, EmployeesModule, DashboardModule],
  controllers: [AiController, ConversationController, FounderNotesController],
  providers: [
    {
      provide: AI_PROVIDER,
      inject: [aiConfig.KEY],
      useFactory: (config: ConfigType<typeof aiConfig>): AiProvider => {
        switch (config.provider) {
          case 'openai':
            return new OpenAiProvider(config);
          case 'claude':
            return new ClaudeProvider(config);
        }
      },
    },
    { provide: AI_AGENTS, useValue: ERP_AGENTS },
    AgentRegistry,
    { provide: TOOL_RUNNER, useClass: ErpLookups },
    RegistrationSteps,
    CustomerMessenger,
    DealActions,
    { provide: ACTION_RUNNER, useClass: ErpActions },
    CustomerLookups,
    AiOrchestrator,
    FollowUpReader,
    { provide: CONVERSATION_STORE, useClass: JsonConversationStore },
    { provide: CONVERSATION_SETTINGS, inject: [aiConfig.KEY], useFactory: (config: ConfigType<typeof aiConfig>) => config },
    ConversationContacts,
    FounderNotesRepository,
    FounderKnowledge,
    ConversationService,
  ],
  exports: [AiOrchestrator, AgentRegistry, ConversationService, FollowUpReader, CustomerMessenger],
})
export class AiModule {}
