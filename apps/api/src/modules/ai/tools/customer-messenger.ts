import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { AuthUser } from '@erp/shared-types';

/** Sends a message to a customer's number on a channel. Implemented by the channel (WhatsApp), not by the AI module. */
export interface MessengerPort {
  /** The conversation a message to this 10-digit mobile number would go to. Throws, saying why, when none can be sent now. */
  check(mobile: string): Promise<string>;
  /** Sends it, checking again. Returns the conversation's ID. */
  send(mobile: string, text: string, user: AuthUser): Promise<string>;
}

/** Where the channel plugs itself in, so the AI module does not depend on it. */
@Injectable()
export class CustomerMessenger implements MessengerPort {
  private port?: MessengerPort;

  connect(port: MessengerPort): void {
    this.port = port;
  }

  async check(mobile: string): Promise<string> {
    return this.ready().check(mobile);
  }

  async send(mobile: string, text: string, user: AuthUser): Promise<string> {
    return this.ready().send(mobile, text, user);
  }

  private ready(): MessengerPort {
    if (!this.port) throw new ServiceUnavailableException('WhatsApp is not set up on this server');
    return this.port;
  }
}
