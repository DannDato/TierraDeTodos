import { useEffect, useEffectEvent, useState } from "react";
import api from "../api/axios";

const connections = new Map();

function subscribe(token, listener) {
  let entry = connections.get(token);
  if (!entry) {
    const url = new URL("/api/launcher/session-events", location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const listeners = new Set();
    let socket;
    let retry;
    let delay = 1000;

    function connect() {
      socket = new WebSocket(url);
      socket.addEventListener("open", () => { if (listeners.size) socket.send(token); });
      socket.addEventListener("message", ({ data }) => {
        if (data === "ready") delay = 1000;
        for (const callback of listeners) callback(data);
      });
      socket.addEventListener("close", ({ code }) => {
        if (!listeners.size) return;
        if (code === 4001) {
          if (localStorage.getItem('token') === token) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            location.replace('/login');
          }
          return;
        }
        if (code === 4000) for (const callback of listeners) callback("access-changed");
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30_000);
      });
    }

    entry = { listeners, close: () => { clearTimeout(retry); socket?.close(); } };
    connections.set(token, entry);
    connect();
  }
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
    if (!entry.listeners.size) {
      entry.close();
      connections.delete(token);
    }
  };
}

export function useAdminAccessEvents() {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    return subscribe(token, event => {
      if (event === "ready" || event === "access-changed") setRevision(value => value + 1);
    });
  }, []);
  return revision;
}
export function useTicketEvents(embedded = false, notificationsOnly = false) {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    if (embedded) {
      window.addEventListener("tdtl:tickets-changed", refresh);
      return () => window.removeEventListener("tdtl:tickets-changed", refresh);
    }

    const token = localStorage.getItem("token");
    if (!token) return;
    return subscribe(token, data => {
      if (data === "ready" || (!notificationsOnly && data === "tickets-changed")) refresh();
      if (notificationsOnly && data === "notifications-changed") refresh();
      if (notificationsOnly && typeof data === "string" && data.startsWith("{")) {
        try {
          if (JSON.parse(data).type === "ticket-reply") refresh();
        } catch { /* ignora mensajes de otros protocolos */ }
      }
    });
  }, [embedded, notificationsOnly]);

  return revision;
}

export function useLiveConversation({ ticket, revision, basePath, setData, setLoading }) {
  const ticketId = ticket?.id;
  const failed = useEffectEvent(() => setData(previous => previous ?? { ticket, messages: [] }));

  useEffect(() => {
    if (!ticketId) return;
    const controller = new AbortController();
    api.get(basePath + "/" + ticketId + "/messages", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setData(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) failed();
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [ticketId, revision, basePath, setData, setLoading]);
}

export function addTicketMessage(previous, message) {
  if (!previous || Number(previous.ticket?.id) !== Number(message.ticketId) ||
      previous.messages.some(entry => entry.id === message.id)) return previous;
  return { ...previous, messages: [...previous.messages, message] };
}
