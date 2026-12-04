import { request } from "../lib/api";

/** Calls to /api/mcp (MCP integration management). Everything except getMcpInfo needs the web session. */

export interface McpInfo {
  enabled: boolean;
  /** Public URL of the MCP endpoint, e.g. https://api.example.pl/mcp. Null when disabled. */
  serverUrl: string | null;
}

export interface McpToken {
  id: string;
  name: string;
  canWrite: boolean;
  createdAtUtc: string;
  expiresAtUtc: string;
  revokedAtUtc: string | null;
}

export interface IssuedMcpToken {
  details: McpToken;
  /** Shown only once. */
  token: string;
}

export interface McpConnectedClient {
  clientId: string;
  clientName: string;
  connectedAtUtc: string | null;
}

export interface McpOAuthRequest {
  requestId: string;
  clientName: string;
  scopes: string[];
}

const AUTH = { auth: true } as const;

export const getMcpInfo = () => request<McpInfo>("/api/mcp/info");

export const getMcpTokens = () => request<McpToken[]>("/api/mcp/tokens", AUTH);

export const createMcpToken = (body: { name: string; canWrite: boolean; expiresInDays: number }) =>
  request<IssuedMcpToken>("/api/mcp/tokens", { ...AUTH, method: "POST", body });

export const revokeMcpToken = (id: string) =>
  request<void>(`/api/mcp/tokens/${encodeURIComponent(id)}`, { ...AUTH, method: "DELETE" });

export const getMcpInstructions = () => request<{ instructions: string | null }>("/api/mcp/instructions", AUTH);

export const saveMcpInstructions = (instructions: string) =>
  request<{ instructions: string | null }>("/api/mcp/instructions", { ...AUTH, method: "PUT", body: { instructions } });

export const getMcpClients = () => request<McpConnectedClient[]>("/api/mcp/oauth/clients", AUTH);

export const disconnectMcpClient = (clientId: string) =>
  request<void>(`/api/mcp/oauth/clients/${encodeURIComponent(clientId)}`, { ...AUTH, method: "DELETE" });

export const getMcpOAuthRequest = (id: string) =>
  request<McpOAuthRequest>(`/api/mcp/oauth/requests/${encodeURIComponent(id)}`, AUTH);

export const decideMcpOAuth = (requestId: string, approve: boolean) =>
  request<{ redirectUrl: string }>("/api/mcp/oauth/consent", { ...AUTH, method: "POST", body: { requestId, approve } });
