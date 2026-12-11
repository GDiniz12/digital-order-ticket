"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, RotateCcw, XCircle } from "lucide-react";
import { apiFetch, formatBRL, formatTimeShort, minutesAgo } from "@/lib/api";
import { Order, OrderStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface Props {
  orders: Order[];
  adminToken: string;
  onRefresh: () => Promise<void>;
}

export function AdminQueueSection({ orders, adminToken, onRefresh }: Props) {
  const [filter, setFilter] = useState<"RECEIVED" | "DELIVERED" | "ALL">(
    "RECEIVED"
  );
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const receivedOrders = orders.filter((o) => o.status === "RECEIVED");
  const filteredOrders =
    filter === "ALL" ? orders : orders.filter((o) => o.status === filter);

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    if (
      status === "CANCELLED" &&
      !confirm(
        "Cancelar este pedido? O valor será automaticamente estornado da conta da pessoa."
      )
    ) {
      return;
    }

    setBusyOrderId(orderId);
    try {
      await apiFetch(
        `/api/admin/orders/${orderId}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        },
        adminToken
      );
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao atualizar pedido.");
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={filter === "RECEIVED" ? "default" : "neutral"}
          size="sm"
          onClick={() => setFilter("RECEIVED")}
        >
          <Clock className="w-4 h-4" />
          Na Fila ({receivedOrders.length})
        </Button>
        <Button
          variant={filter === "DELIVERED" ? "default" : "neutral"}
          size="sm"
          onClick={() => setFilter("DELIVERED")}
        >
          Entregues
        </Button>
        <Button
          variant={filter === "ALL" ? "default" : "neutral"}
          size="sm"
          onClick={() => setFilter("ALL")}
        >
          Todos
        </Button>
      </div>

      {filteredOrders.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="font-heading text-lg">
              {filter === "RECEIVED"
                ? "Nenhum pedido na fila agora."
                : "Nenhum pedido encontrado."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredOrders.map((order) => (
            <Card key={order.id} className="flex flex-col justify-between">
              <div>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg">
                        {order.tab?.customerName || "Cliente"}
                      </CardTitle>
                      <CardDescription>
                        #{order.tab?.accessCode || "----"} •{" "}
                        {formatTimeShort(order.createdAt)} (
                        {minutesAgo(order.createdAt)})
                      </CardDescription>
                    </div>
                    {order.status === "RECEIVED" && (
                      <Badge variant="default">Na fila</Badge>
                    )}
                    {order.status === "DELIVERED" && (
                      <Badge variant="secondary">Entregue</Badge>
                    )}
                    {order.status === "CANCELLED" && (
                      <Badge variant="secondary">Cancelado</Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between text-sm"
                      >
                        <span className="font-heading">
                          {item.quantity}x {item.productNameSnapshot}
                        </span>
                        <span className="font-mono">
                          {formatBRL(item.unitPriceInCents * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {order.note && (
                    <div className="p-2.5 rounded-base border-2 border-border bg-background text-xs">
                      <span className="font-heading">Obs:</span> {order.note}
                    </div>
                  )}

                  <Separator />
                  <div className="flex justify-between items-center font-heading">
                    <span>Total</span>
                    <span>{formatBRL(order.totalInCents)}</span>
                  </div>
                </CardContent>
              </div>

              <CardFooter className="flex flex-wrap gap-2 pt-2">
                {order.status === "RECEIVED" && (
                  <>
                    <Button
                      className="flex-1"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleStatusChange(order.id, "DELIVERED")}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Entregar
                    </Button>
                    <Button
                      variant="neutral"
                      size="icon"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleStatusChange(order.id, "CANCELLED")}
                      title="Cancelar pedido"
                    >
                      <XCircle className="w-4 h-4" />
                    </Button>
                  </>
                )}
                {order.status === "DELIVERED" && (
                  <Button
                    variant="neutral"
                    size="sm"
                    className="w-full"
                    disabled={busyOrderId === order.id}
                    onClick={() => handleStatusChange(order.id, "RECEIVED")}
                  >
                    <RotateCcw className="w-4 h-4" />
                    Voltar para fila
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
