import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '@erp/shared-types';
import { canUseAgent } from './agent.policy';
import type { AgentDefinition } from './agents/agent.types';
import { AI_AGENTS } from './agents';
import { findTool } from './tools/tool-catalogue';

const ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/;

/** What is wrong with an agent definition (empty when it is valid). */
export function agentProblems(agent: AgentDefinition): string[] {
  const problems: string[] = [];
  if (!ID_PATTERN.test(agent.id)) problems.push(`id "${agent.id}" must be 2-40 lower-case letters, digits or hyphens`);
  for (const field of ['name', 'role', 'description', 'instructions'] as const) {
    if (!agent[field]?.trim()) problems.push(`${field} is required`);
  }
  if (agent.modules.length === 0) problems.push('at least one module is required');
  if (agent.requiredPermissions.length === 0) problems.push('at least one required permission is needed');
  for (const name of agent.tools) {
    const tool = findTool(name);
    if (!tool) problems.push(`unknown tool "${name}"`);
    else {
      if (!agent.modules.includes(tool.module)) problems.push(`tool "${name}" is in ${tool.module}, which the agent may not use`);
      if (tool.access === 'write' && agent.permissionLevel === 'read') problems.push(`tool "${name}" writes, but the agent is read-only`);
    }
  }
  if (new Set(agent.tools).size !== agent.tools.length) problems.push('tools are listed twice');
  if (agent.routing.keywords.length === 0) problems.push('at least one routing keyword is required');
  if (agent.routing.keywords.some((k) => k !== k.trim().toLowerCase() || !k)) problems.push('routing keywords must be lower case and trimmed');
  if (!Number.isInteger(agent.maxOutputTokens) || agent.maxOutputTokens < 256 || agent.maxOutputTokens > 64000) {
    problems.push('maxOutputTokens must be a whole number from 256 to 64,000');
  }
  return problems;
}

/** All agents, by ID, in registration order. Agents are checked when registered and frozen afterwards. */
@Injectable()
export class AgentRegistry {
  private readonly agents = new Map<string, AgentDefinition>();

  constructor(@Inject(AI_AGENTS) agents: readonly AgentDefinition[] = []) {
    for (const agent of agents) this.register(agent);
  }

  register(agent: AgentDefinition): void {
    const problems = agentProblems(agent);
    if (this.agents.has(agent.id)) problems.push(`an agent with id "${agent.id}" is already registered`);
    if (problems.length > 0) throw new Error(`Invalid agent "${agent.id}": ${problems.join('; ')}`);
    this.agents.set(
      agent.id,
      Object.freeze({
        ...agent,
        modules: Object.freeze([...agent.modules]) as AgentDefinition['modules'],
        tools: Object.freeze([...agent.tools]) as string[],
        requiredPermissions: Object.freeze([...agent.requiredPermissions]) as AgentDefinition['requiredPermissions'],
        routing: Object.freeze({ ...agent.routing, keywords: Object.freeze([...agent.routing.keywords]) as string[] }),
      }),
    );
  }

  get(id: string): AgentDefinition | undefined {
    return this.agents.get(id);
  }

  list(): AgentDefinition[] {
    return [...this.agents.values()];
  }

  /** The agents this user may use, in registration order. */
  availableTo(user: Pick<AuthUser, 'permissions'>): AgentDefinition[] {
    return this.list().filter((agent) => canUseAgent(agent, user));
  }
}
