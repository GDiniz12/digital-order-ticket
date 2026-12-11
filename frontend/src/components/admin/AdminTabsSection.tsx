"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  DollarSign,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  apiFetch,
  formatBRL,
  formatTimeShort,
  parseBRLToCents,
} from "@/lib/api";
import {
  AdminTabsSummary,
  Category,
  PaymentMethod,
  Product,
  Tab,
} from "@/lib/types";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Props {
  tabs: Tab[];
  summary: AdminTabsSummary | null;
  categories?: Category[];
  adminToken: string;
  onRefresh: () => Promise<void>;
}

export function AdminTabsSection({
  tabs,
  summary,
  categories = [],
  adminToken,
  onRefresh,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"OPEN" | "CLOSED" | "ALL">(
    "OPEN"
  );
  const [selectedTabId, setSelectedTabId] = useState<string | null>(null);

  // Create manual tab modal
  const [showNewTabModal, setShowNewTabModal] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [creatingTab, setCreatingTab] = useState(false);

  // Manual order modal inside selected tab
  const [showAddOrderModal, setShowAddOrderModal] = useState(false);
  const [manualMode, setManualMode] = useState<"MENU" | "CUSTOM">("MENU");
  const [manualCart, setManualCart] = useState<Record<string, number>>({});
  const [customItemName, setCustomItemName] = useState("");
  const [customItemPrice, setCustomItemPrice] = useState("");
  const [customItemQty, setCustomItemQty] = useState(1);
  const [manualOrderStatus, setManualOrderStatus] = useState<
    "DELIVERED" | "RECEIVED"
  >("DELIVERED");
  const [manualOrderNote, setManualOrderNote] = useState("");
  const [submittingManualOrder, setSubmittingManualOrder] = useState(false);

  // Partial payment / Close account modal
  const [paymentModalMode, setPaymentModalMode] = useState<
    "PARTIAL" | "CLOSE" | null
  >(null);
  const [paymentAmountStr, setPaymentAmountStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [paymentNote, setPaymentNote] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const selectedTab = useMemo(
    () => tabs.find((t) => t.id === selectedTabId) || null,
    [tabs, selectedTabId]
  );

  const allProducts = useMemo(() => {
    const list: Product[] = [];
    for (const c of categories) {
      for (const p of c.products) {
        list.push(p);
      }
    }
    return list;
  }, [categories]);

  const filteredTabs = useMemo(() => {
    return tabs.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.customerName.toLowerCase().includes(q) ||
        t.accessCode.toLowerCase().includes(q)
      );
    });
  }, [tabs, statusFilter, search]);

  const handleCreateTab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCustomerName.trim().length < 2) return;
    setCreatingTab(true);
    try {
      const res = await apiFetch<{ tab: Tab }>(
        "/api/admin/tabs",
        {
          method: "POST",
          body: JSON.stringify({ customerName: newCustomerName.trim() }),
        },
        adminToken
      );
      setNewCustomerName("");
      setShowNewTabModal(false);
      await onRefresh();
      setSelectedTabId(res.tab.id);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao criar comanda.");
    } finally {
      setCreatingTab(false);
    }
  };

  const handleSubmitManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTab) return;

    const items =
      manualMode === "MENU"
        ? Object.entries(manualCart)
            .filter(([, q]) => q > 0)
            .map(([productId, quantity]) => ({ productId, quantity }))
        : [
            {
              customName: customItemName.trim(),
              customPriceInCents: parseBRLToCents(customItemPrice),
              quantity: customItemQty,
            },
          ];

    if (items.length === 0) return;

    setSubmittingManualOrder(true);
    try {
      await apiFetch(
        `/api/admin/tabs/${selectedTab.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            status: manualOrderStatus,
            note: manualOrderNote.trim() || undefined,
            items,
          }),
        },
        adminToken
      );
      setManualCart({});
      setCustomItemName("");
      setCustomItemPrice("");
      setCustomItemQty(1);
      setManualOrderNote("");
      setShowAddOrderModal(false);
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao lançar pedido.");
    } finally {
      setSubmittingManualOrder(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTab || !paymentModalMode) return;
    setSubmittingPayment(true);
    try {
      if (paymentModalMode === "PARTIAL") {
        const amountInCents = parseBRLToCents(paymentAmountStr);
        await apiFetch(
          `/api/admin/tabs/${selectedTab.id}/payments`,
          {
            method: "POST",
            body: JSON.stringify({
              amountInCents,
              method: paymentMethod,
              note: paymentNote.trim() || undefined,
            }),
          },
          adminToken
        );
      } else {
        await apiFetch(
          `/api/admin/tabs/${selectedTab.id}/close`,
          {
            method: "POST",
            body: JSON.stringify({
              method: paymentMethod,
              note: paymentNote.trim() || undefined,
            }),
          },
          adminToken
        );
      }
      setPaymentAmountStr("");
      setPaymentNote("");
      setPaymentModalMode(null);
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao registrar pagamento.");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleReopenTab = async (tabId: string) => {
    try {
      await apiFetch(
        `/api/admin/tabs/${tabId}/reopen`,
        { method: "POST" },
        adminToken
      );
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao reabrir comanda.");
    }
  };

  const handleDeleteTab = async (tabId: string) => {
    if (!confirm("Excluir esta comanda permanentemente?")) return;
    try {
      await apiFetch(
        `/api/admin/tabs/${tabId}`,
        { method: "DELETE" },
        adminToken
      );
      if (selectedTabId === tabId) setSelectedTabId(null);
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao excluir comanda.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Comandas Abertas</CardDescription>
              <CardTitle className="text-2xl">{summary.openTabsCount}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>A Receber</CardDescription>
              <CardTitle className="text-2xl">
                {formatBRL(summary.totalOpenReceivableInCents)}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Recebido</CardDescription>
              <CardTitle className="text-2xl">
                {formatBRL(summary.totalPaidInCents)}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      {/* Filter & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-60" />
            <Input
              placeholder="Buscar nome ou código..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button
            variant={statusFilter === "OPEN" ? "default" : "neutral"}
            size="sm"
            onClick={() => setStatusFilter("OPEN")}
          >
            Abertas
          </Button>
          <Button
            variant={statusFilter === "CLOSED" ? "default" : "neutral"}
            size="sm"
            onClick={() => setStatusFilter("CLOSED")}
          >
            Fechadas
          </Button>
          <Button
            variant={statusFilter === "ALL" ? "default" : "neutral"}
            size="sm"
            onClick={() => setStatusFilter("ALL")}
          >
            Todas
          </Button>
        </div>

        <Button onClick={() => setShowNewTabModal(true)}>
          <UserPlus className="w-4 h-4" />
          Nova Comanda
        </Button>
      </div>

      {/* Tabs Grid */}
      {filteredTabs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="font-heading text-lg">Nenhuma comanda encontrada.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTabs.map((t) => (
            <Card key={t.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg">{t.customerName}</CardTitle>
                    <CardDescription>
                      #{t.accessCode} • {formatTimeShort(t.createdAt)}
                    </CardDescription>
                  </div>
                  <Badge variant={t.status === "OPEN" ? "default" : "secondary"}>
                    {t.status === "OPEN" ? "Aberta" : "Fechada"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>Consumo</span>
                  <span className="font-heading">
                    {formatBRL(t.totalConsumedInCents)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Pago</span>
                  <span className="font-heading">
                    {formatBRL(t.totalPaidInCents)}
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-heading">
                  <span>Restante</span>
                  <span>{formatBRL(t.remainingInCents)}</span>
                </div>
              </CardContent>
              <CardFooter className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => setSelectedTabId(t.id)}
                >
                  <ReceiptText className="w-4 h-4" />
                  Gerenciar
                </Button>
                <Button
                  variant="neutral"
                  size="icon"
                  onClick={() => handleDeleteTab(t.id)}
                  title="Excluir comanda"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* Selected Tab Details Dialog */}
      <Dialog
        open={!!selectedTab}
        onOpenChange={(open) => !open && setSelectedTabId(null)}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedTab && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {selectedTab.customerName} (#{selectedTab.accessCode})
                </DialogTitle>
                <DialogDescription>
                  Status: {selectedTab.status === "OPEN" ? "Aberta" : "Fechada"}{" "}
                  • Restante: {formatBRL(selectedTab.remainingInCents)}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-wrap gap-2">
                {selectedTab.status === "OPEN" ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() => setShowAddOrderModal(true)}
                    >
                      <Plus className="w-4 h-4" />
                      Lançar Item
                    </Button>
                    <Button
                      variant="neutral"
                      size="sm"
                      onClick={() => setPaymentModalMode("PARTIAL")}
                    >
                      <DollarSign className="w-4 h-4" />
                      Pagamento Parcial
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setPaymentModalMode("CLOSE")}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Fechar Comanda
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="neutral"
                    size="sm"
                    onClick={() => handleReopenTab(selectedTab.id)}
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reabrir Comanda
                  </Button>
                )}
              </div>

              <Separator />

              <div className="space-y-3">
                <h4 className="font-heading text-sm">Pedidos</h4>
                {selectedTab.orders.length === 0 ? (
                  <p className="text-sm opacity-75">Nenhum pedido ainda.</p>
                ) : (
                  selectedTab.orders.map((o) => (
                    <Card key={o.id}>
                      <CardContent className="p-3 space-y-1 text-sm">
                        <div className="flex justify-between font-heading">
                          <span>{formatTimeShort(o.createdAt)}</span>
                          <span>{formatBRL(o.totalInCents)}</span>
                        </div>
                        {o.items.map((i) => (
                          <div key={i.id} className="flex justify-between">
                            <span>
                              {i.quantity}x {i.productNameSnapshot}
                            </span>
                            <span>
                              {formatBRL(i.unitPriceInCents * i.quantity)}
                            </span>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* New Tab Dialog */}
      <Dialog open={showNewTabModal} onOpenChange={setShowNewTabModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Comanda</DialogTitle>
            <DialogDescription>
              Abra uma comanda manualmente para um cliente no balcão.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTab} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-tab-name">Nome do cliente</Label>
              <Input
                id="new-tab-name"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Ex: Maria"
              />
            </div>
            <Button type="submit" className="w-full" disabled={creatingTab}>
              {creatingTab ? "Criando..." : "Criar Comanda"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manual Order Dialog */}
      <Dialog open={showAddOrderModal} onOpenChange={setShowAddOrderModal}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lançar Item na Comanda</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitManualOrder} className="space-y-4">
            <Tabs
              value={manualMode}
              onValueChange={(v) => setManualMode(v as "MENU" | "CUSTOM")}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="MENU">Do Cardápio</TabsTrigger>
                <TabsTrigger value="CUSTOM">Avulso</TabsTrigger>
              </TabsList>
              <TabsContent value="MENU" className="space-y-2 mt-3 max-h-60 overflow-y-auto">
                {allProducts.map((p) => {
                  const qty = manualCart[p.id] || 0;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2 border-2 border-border rounded-base"
                    >
                      <div>
                        <p className="font-heading text-sm">{p.name}</p>
                        <p className="text-xs opacity-75">
                          {formatBRL(p.priceInCents)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="neutral"
                          size="sm"
                          onClick={() =>
                            setManualCart((prev) => ({
                              ...prev,
                              [p.id]: Math.max(0, (prev[p.id] || 0) - 1),
                            }))
                          }
                        >
                          -
                        </Button>
                        <span className="font-heading w-5 text-center">
                          {qty}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            setManualCart((prev) => ({
                              ...prev,
                              [p.id]: (prev[p.id] || 0) + 1,
                            }))
                          }
                        >
                          +
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </TabsContent>
              <TabsContent value="CUSTOM" className="space-y-3 mt-3">
                <div className="space-y-1">
                  <Label>Nome do item</Label>
                  <Input
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder="Ex: Dose especial"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Preço (R$)</Label>
                    <Input
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(e.target.value)}
                      placeholder="15,00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Quantidade</Label>
                    <Input
                      type="number"
                      min={1}
                      value={customItemQty}
                      onChange={(e) =>
                        setCustomItemQty(Number(e.target.value) || 1)
                      }
                    />
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <div className="space-y-1">
              <Label>Status inicial</Label>
              <Select
                value={manualOrderStatus}
                onValueChange={(v) =>
                  setManualOrderStatus(v as "DELIVERED" | "RECEIVED")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DELIVERED">Já entregue</SelectItem>
                  <SelectItem value="RECEIVED">Enviar para fila</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Observação (opcional)</Label>
              <Input
                value={manualOrderNote}
                onChange={(e) => setManualOrderNote(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submittingManualOrder}
            >
              {submittingManualOrder ? "Lançando..." : "Confirmar Lançamento"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Payment Dialog */}
      <Dialog
        open={!!paymentModalMode}
        onOpenChange={(open) => !open && setPaymentModalMode(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {paymentModalMode === "PARTIAL"
                ? "Registrar Pagamento Parcial"
                : "Fechar Comanda"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitPayment} className="space-y-4">
            {paymentModalMode === "PARTIAL" && (
              <div className="space-y-1">
                <Label>Valor (R$)</Label>
                <Input
                  value={paymentAmountStr}
                  onChange={(e) => setPaymentAmountStr(e.target.value)}
                  placeholder="25,00"
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Forma de pagamento</Label>
              <Select
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PIX">Pix</SelectItem>
                  <SelectItem value="CASH">Dinheiro</SelectItem>
                  <SelectItem value="CARD">Cartão</SelectItem>
                  <SelectItem value="OTHER">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Observação (opcional)</Label>
              <Input
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={submittingPayment}
            >
              {submittingPayment ? "Salvando..." : "Confirmar"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
