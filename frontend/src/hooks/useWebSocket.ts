import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import i18n from "../i18n";
import { api } from "../api/client";
import { formatPrice } from "../lib/format";
import { useAuthStore } from "../stores/useAuthStore";
import { useShopStore } from "../stores/useShopStore";
import { Lang } from "../types";

export function useNotificationsSocket() {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const pushToast = useShopStore((s) => s.pushToast);
  const qc = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(1000);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user || !accessToken) return;
    let unmounted = false;

    const connect = async () => {
      try {
        const res = await api.post("/auth/ws-ticket");
        const ticket = res.data.ticket as string;
        if (unmounted) return;

        const configured = import.meta.env.VITE_WS_URL as string | undefined;
        let wsUrl: string;
        if (configured && (configured.startsWith("ws://") || configured.startsWith("wss://"))) {
          wsUrl = `${configured}?ticket=${encodeURIComponent(ticket)}`;
        } else {
          const proto = window.location.protocol === "https:" ? "wss" : "ws";
          wsUrl = `${proto}://${window.location.host}/ws/notifications?ticket=${encodeURIComponent(ticket)}`;
        }

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        let pingInterval: number | null = null;
        ws.onopen = () => {
          retryRef.current = 1000;
          qc.invalidateQueries({ queryKey: ["my-orders"] });
          qc.invalidateQueries({ queryKey: ["admin-orders"] });
          pingInterval = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send("ping");
          }, 25000);
        };

        ws.onmessage = (evt) => {
          if (evt.data === "pong") return;
          try {
            const msg = JSON.parse(evt.data);
            if (msg.type === "order.created") {
              qc.invalidateQueries({ queryKey: ["admin-orders"] });
              qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
              pushToast({
                title: i18n.t("ws.new_order", { num: msg.data.order_number }),
                description: `${msg.data.contact_name} — ${formatPrice(Number(msg.data.total), (i18n.language as Lang) || "ru")}`,
                variant: "info",
              });
            } else if (msg.type === "order.status_changed") {
              qc.invalidateQueries({ queryKey: ["my-orders"] });
              qc.invalidateQueries({ queryKey: ["order", String(msg.data.order_id)] });
              qc.invalidateQueries({ queryKey: ["order", msg.data.order_id] });
              qc.invalidateQueries({ queryKey: ["order-verify", String(msg.data.order_id)] });
              qc.invalidateQueries({ queryKey: ["admin-orders"] });
              qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
              pushToast({
                title: i18n.t("ws.order_title", { num: msg.data.order_number }),
                description: i18n.t("ws.status_changed", {
                  status: i18n.t(`statuses.${msg.data.status}`, msg.data.status),
                  pay: i18n.t(`statuses.${msg.data.payment_status}`, msg.data.payment_status),
                }),
                variant: "success",
              });
            }
          } catch {
            // ignore non-JSON frames
          }
        };

        ws.onclose = () => {
          if (pingInterval) clearInterval(pingInterval);
          if (!unmounted) {
            const wait = Math.min(retryRef.current, 15000);
            retryRef.current = wait * 1.8;
            timerRef.current = window.setTimeout(connect, wait);
          }
        };

        ws.onerror = () => ws.close();
      } catch {
        if (!unmounted) {
          timerRef.current = window.setTimeout(connect, Math.min(retryRef.current, 15000));
        }
      }
    };

    connect();
    return () => {
      unmounted = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [user?.id, accessToken]);
}
