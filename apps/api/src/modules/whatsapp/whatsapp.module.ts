import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { AiModule } from '../ai/ai.module';
import { CrmModule } from '../crm/crm.module';
import { SalesModule } from '../sales/sales.module';
import { TwilioWhatsAppSender, WHATSAPP_SENDER } from './twilio.sender';
import { whatsappConfig } from './whatsapp.config';
import { WhatsAppController, WhatsAppWebhookController } from './whatsapp.controller';
import { WhatsAppEnquiries } from './whatsapp.leads';
import { JsonWhatsAppLogStore, WHATSAPP_LOG } from './whatsapp.log';
import { WhatsAppFollowUps } from './whatsapp.follow-ups';
import { WhatsAppQuotations } from './whatsapp.quotations';
import { WhatsAppService } from './whatsapp.service';

/**
 * WhatsApp through Twilio (AI-4): webhooks, sending, delivery status, the 24-hour window and handover. Uses the AI
 * module only through ConversationService and FollowUpReader; the AI module does not know this one exists. Credentials come from the
 * TWILIO_ settings and stay on the server. An enquiry from an unknown number becomes a CRM lead, and
 * what customers ask staff to do becomes a follow-up (WhatsAppEnquiries, read by the AI module's FollowUpReader).
 */
@Module({
  imports: [ConfigModule.forFeature(whatsappConfig), AiModule, CrmModule, SalesModule],
  controllers: [WhatsAppWebhookController, WhatsAppController],
  providers: [
    { provide: WHATSAPP_SENDER, inject: [whatsappConfig.KEY], useFactory: (config: ConfigType<typeof whatsappConfig>) => new TwilioWhatsAppSender(config) },
    { provide: WHATSAPP_LOG, useClass: JsonWhatsAppLogStore },
    WhatsAppEnquiries,
    WhatsAppService,
    WhatsAppFollowUps,
    WhatsAppQuotations,
  ],
})
export class WhatsAppModule {}
