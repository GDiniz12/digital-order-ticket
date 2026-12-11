import { ServerResponse } from "http";

export type RealtimeEventType =
  | "CONNECTED"
  | "SETTINGS_UPDATED"
  | "MENU_UPDATED"
  | "ORDER_CREATED"
  | "ORDER_UPDATED"
  | "TAB_UPDATED";

export interface RealtimeEvent {
  type: RealtimeEventType;
  tabToken?: string;
  tabId?: string;
  orderId?: string;
  payload?: unknown;
  timestamp: string;
}

interface SSEClient {
  id: string;
  res: ServerResponse;
  role: "ADMIN" | "GUEST";
  tabToken?: string;
}

class EventHub {
  private clients = new Map<string, SSEClient>();

  addClient(client: SSEClient) {
    this.clients.set(client.id, client);
    this.sendToClient(client, {
      type: "CONNECTED",
      timestamp: new Date().toISOString(),
    });
  }

  removeClient(id: string) {
    this.clients.delete(id);
  }

  private sendToClient(client: SSEClient, event: RealtimeEvent) {
    try {
      client.res.write(`data: ${JSON.stringify(event)}\n\n`);
    } catch {
      this.clients.delete(client.id);
    }
  }

  broadcast(event: Omit<RealtimeEvent, "timestamp">) {
    const fullEvent: RealtimeEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };

    for (const client of this.clients.values()) {
      if (client.role === "ADMIN") {
        this.sendToClient(client, fullEvent);
        continue;
      }

      // Guest clients receive global menu/settings events OR events for their own tab
      const isGlobal =
        fullEvent.type === "MENU_UPDATED" || fullEvent.type === "SETTINGS_UPDATED";
      const isOwnTab =
        Boolean(fullEvent.tabToken) && client.tabToken === fullEvent.tabToken;

      if (isGlobal || isOwnTab) {
        this.sendToClient(client, fullEvent);
      }
    }
  }

  heartbeat() {
    for (const client of this.clients.values()) {
      try {
        client.res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        this.clients.delete(client.id);
      }
    }
  }
}

export const eventHub = new EventHub();

setInterval(() => {
  eventHub.heartbeat();
}, 25_000).unref();
