import { ForbiddenException } from '@nestjs/common';
import type { AuthUser, Permission } from '@erp/shared-types';
import type { AgentDefinition } from './agents/agent.types';
import { findTool, type AgentTool } from './tools/tool-catalogue';

/**
 * Backend permission checks for agents. An agent never has more rights than the signed-in user: an action needs the
 * agent to list the tool, the tool's module to be among the agent's modules, the agent's level to allow writing
 * (for write tools), and the user to hold the tool's permission.
 */

type Caller = Pick<AuthUser, 'permissions'>;

const has = (user: Caller, permission: Permission) => user.permissions.includes(permission);

/** The user holds every permission the agent requires. */
export function canUseAgent(agent: AgentDefinition, user: Caller): boolean {
  return agent.requiredPermissions.every((p) => has(user, p));
}

/** Why an action is refused, or undefined when it is allowed. */
export function actionDenial(agent: AgentDefinition, toolName: string, user: Caller): string | undefined {
  if (!canUseAgent(agent, user)) return `You cannot use the ${agent.name}`;
  if (!agent.tools.includes(toolName)) return `The ${agent.name} has no action "${toolName}"`;
  const tool = findTool(toolName);
  if (!tool) return `Unknown action "${toolName}"`;
  if (!agent.modules.includes(tool.module)) return `The ${agent.name} may not work in ${tool.module}`;
  if (tool.access === 'write' && agent.permissionLevel !== 'write') return `The ${agent.name} may only read records`;
  if (!has(user, tool.permission)) return `You do not have permission for "${toolName}" (${tool.permission})`;
  return undefined;
}

/** The tools this agent may use for this user. */
export function permittedTools(agent: AgentDefinition, user: Caller): AgentTool[] {
  return agent.tools.filter((name) => actionDenial(agent, name, user) === undefined).map((name) => findTool(name)!);
}

/** Throws 403 unless the action is allowed. Every tool call must pass through here before it runs. */
export function authoriseAction(agent: AgentDefinition, toolName: string, user: Caller): AgentTool {
  const denial = actionDenial(agent, toolName, user);
  if (denial) throw new ForbiddenException(denial);
  return findTool(toolName)!;
}
