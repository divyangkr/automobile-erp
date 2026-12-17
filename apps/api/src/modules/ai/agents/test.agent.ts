import type { AiTier } from '@erp/shared-types';

/** The AI-1 connection test agent: fixed instructions and limits only, not in the registry. */
export interface TestAgentDefinition {
  id: string;
  name: string;
  instructions: string;
  tier: AiTier;
  maxOutputTokens: number;
  effort: 'low' | 'medium' | 'high';
}

/** Demonstrates the integration end to end. It has no ERP data and no tools. */
export const TEST_AGENT: TestAgentDefinition = {
  id: 'test',
  name: 'Test agent',
  instructions: [
    'You are the test assistant of Demo Motors, a car dealership in Pune, India, built into its ERP system.',
    'This is a connection test: you have no access to ERP records, customers, stock or prices, and no tools.',
    'If asked for dealership data, say that you cannot see it yet.',
    'Reply in plain British English, in at most three short sentences.',
  ].join(' '),
  tier: 'small',
  maxOutputTokens: 4000,
  effort: 'low',
};
