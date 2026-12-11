"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  LogOut,
  Minus,
  Plus,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  AlertCircle,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  API_URL,
  apiFetch,
  formatBRL,
  formatTimeShort,
  resolveImageUrl,
} from "@/lib/api";
import { BarSettings, Category, Product, Tab } from "@/lib/types";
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
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const STORAGE_TAB_TOKEN = "bar_fefe_tab_token";

function stripEmojis(text: string): string {
  return text.replace(/\p{Extended_Pictographic}/gu, "").trim();
}

export default function GuestHomePage() {
  const [settings, setSettings] = useState<BarSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tab, setTab] = useState<Tab | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Navigation & UI state
  const [activeView, setActiveView] = useState<"MENU" | "TAB">("MENU");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [orderNote, setOrderNote] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Onboarding modal state
  const [onboardingMode, setOnboardingMode] = useState<"NEW" | "JOIN">("NEW");
  const [nameInput, setNameInput] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showSwitchModal, setShowSwitchModal] = useState(false);

  // Copy feedback
  const [copiedPix, setCopiedPix] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const tabTokenRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const fetchMenu = useCallback(async () => {
    try {
      const data = await apiFetch<{
        settings: BarSettings;
        categories: Category[];
      }>("/api/menu");
      setSettings(data.settings);
      setCategories(data.categories);
      setErrorBanner(null);
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar o cardápio."
      );
    }
  }, []);

  const fetchTab = useCallback(async (token: string) => {
    try {
      const data = await apiFetch<{ tab: Tab }>(`/api/tabs/${token}`);
      setTab(data.tab);
      tabTokenRef.current = data.tab.token;
    } catch {
      localStorage.removeItem(STORAGE_TAB_TOKEN);
      setTab(null);
      tabTokenRef.current = null;
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoadingInitial(true);
      await fetchMenu();
      const savedToken = localStorage.getItem(STORAGE_TAB_TOKEN);
      if (savedToken) {
        await fetchTab(savedToken);
      }
      setLoadingInitial(false);
    };
    init();
  }, [fetchMenu, fetchTab]);

  // Realtime SSE connection + visibility wakeup sync
  useEffect(() => {
    const tokenQuery = tab?.token
      ? `?tabToken=${encodeURIComponent(tab.token)}`
      : "";
    const es = new EventSource(`${API_URL}/api/events${tokenQuery}`);

    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data);
        if (
          event.type === "MENU_UPDATED" ||
          event.type === "SETTINGS_UPDATED"
        ) {
          fetchMenu();
        }
        if (
          (event.type === "ORDER_CREATED" ||
            event.type === "ORDER_UPDATED" ||
            event.type === "TAB_UPDATED") &&
          tabTokenRef.current
        ) {
          fetchTab(tabTokenRef.current);
          if (
            event.type === "ORDER_UPDATED" &&
            event.payload?.status === "DELIVERED"
          ) {
            showToast("Seu pedido foi entregue!");
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchMenu();
        if (tabTokenRef.current) {
          fetchTab(tabTokenRef.current);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      es.close();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [tab?.token, fetchMenu, fetchTab, showToast]);

  // Flatten all products for cart calculation
  const allProductsMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const cat of categories) {
      for (const prod of cat.products) {
        map.set(prod.id, prod);
      }
    }
    return map;
  }, [categories]);

  const cartItems = useMemo(() => {
    const list: { product: Product; quantity: number }[] = [];
    for (const [productId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const prod = allProductsMap.get(productId);
      if (prod && prod.isAvailable) {
        list.push({ product: prod, quantity: qty });
      }
    }
    return list;
  }, [cart, allProductsMap]);

  const cartTotalCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const cartTotalCents = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) => sum + item.product.priceInCents * item.quantity,
        0
      ),
    [cartItems]
  );

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const current = prev[productId] || 0;
      const next = Math.max(0, current + delta);
      const copy = { ...prev };
      if (next === 0) {
        delete copy[productId];
      } else {
        copy[productId] = next;
      }
      return copy;
    });
  };

  const handleCreateTab = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (nameInput.trim().length < 2) {
      setAuthError("Digite seu nome ou apelido (mínimo 2 letras).");
      return;
    }

    setAuthLoading(true);
    try {
      const data = await apiFetch<{ tab: Tab }>("/api/tabs", {
        method: "POST",
        body: JSON.stringify({ customerName: nameInput.trim() }),
      });
      localStorage.setItem(STORAGE_TAB_TOKEN, data.tab.token);
      tabTokenRef.current = data.tab.token;
      setTab(data.tab);
      setNameInput("");
      setShowSwitchModal(false);
      showToast(`Bem-vindo(a), ${data.tab.customerName}!`);
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : "Erro ao abrir comanda."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleJoinTab = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (joinCodeInput.replace("#", "").trim().length < 4) {
      setAuthError("Digite o código de 4 dígitos da comanda.");
      return;
    }

    setAuthLoading(true);
    try {
      const data = await apiFetch<{ tab: Tab }>("/api/tabs/join", {
        method: "POST",
        body: JSON.stringify({ accessCode: joinCodeInput.trim() }),
      });
      localStorage.setItem(STORAGE_TAB_TOKEN, data.tab.token);
      tabTokenRef.current = data.tab.token;
      setTab(data.tab);
      setJoinCodeInput("");
      setShowSwitchModal(false);
      showToast(`Conectado à comanda de ${data.tab.customerName}!`);
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : "Código não encontrado."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLeaveLocalTab = () => {
    localStorage.removeItem(STORAGE_TAB_TOKEN);
    tabTokenRef.current = null;
    setTab(null);
    setCart({});
    setShowSwitchModal(false);
    setOnboardingMode("NEW");
  };

  const handleSubmitOrder = async () => {
    if (!tab || cartItems.length === 0) return;
    setSubmittingOrder(true);
    try {
      await apiFetch(`/api/tabs/${tab.token}/orders`, {
        method: "POST",
        body: JSON.stringify({
          note: orderNote.trim() || undefined,
          items: cartItems.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
          })),
        }),
      });
      setCart({});
      setOrderNote("");
      setCartDrawerOpen(false);
      await fetchTab(tab.token);
      setActiveView("TAB");
      showToast("Pedido enviado para o balcão!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao enviar pedido.");
      await fetchMenu();
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!tab) return;
    if (!confirm("Deseja cancelar este pedido antes da entrega?")) return;
    try {
      await apiFetch(`/api/tabs/${tab.token}/orders/${orderId}/cancel`, {
        method: "POST",
      });
      await fetchTab(tab.token);
      showToast("Pedido cancelado e estornado da sua conta.");
    } catch (err: unknown) {
      alert(
        err instanceof Error ? err.message : "Não foi possível cancelar."
      );
      await fetchTab(tab.token);
    }
  };

  const handleCopyPix = async () => {
    if (!settings?.pixKey) return;
    await navigator.clipboard.writeText(settings.pixKey);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 2500);
  };

  const handleCopyCode = async () => {
    if (!tab) return;
    await navigator.clipboard.writeText(tab.accessCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const visibleCategories = useMemo(() => {
    if (selectedCategoryId === "ALL") return categories;
    return categories.filter((c) => c.id === selectedCategoryId);
  }, [categories, selectedCategoryId]);

  const pendingOrdersCount = useMemo(
    () => tab?.orders.filter((o) => o.status === "RECEIVED").length || 0,
    [tab]
  );

  if (loadingInitial) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-background">
        <Card className="p-8 flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-base border-2 border-border shadow-shadow overflow-hidden">
            <img
              src="/logo.jpg"
              alt="Bar do Fefe"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="font-heading text-base">
            Gelando as cervejas e abrindo o cardápio...
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground pb-24">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50">
          <Badge className="px-4 py-2 text-sm shadow-shadow flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </Badge>
        </div>
      )}

      {/* Header */}
      <header className="border-b-2 border-border bg-secondary-background sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-base border-2 border-border shadow-shadow overflow-hidden shrink-0">
              <img
                src="/logo.jpg"
                alt="Bar do Fefe"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading tracking-tight">
                {settings?.barName || "Bar do Fefe"}
              </h1>
              <p className="text-xs sm:text-sm opacity-80">
                Cardápio & Comanda Digital
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {tab ? (
              <Button
                variant="neutral"
                onClick={() => setShowSwitchModal(true)}
                className="gap-2"
              >
                <span className="font-heading">{tab.customerName}</span>
                <Badge variant="default" className="font-mono">
                  #{tab.accessCode}
                </Badge>
              </Button>
            ) : (
              <Button onClick={() => setShowSwitchModal(true)}>
                <KeyRound className="w-4 h-4" />
                Abrir / Entrar na Comanda
              </Button>
            )}

            <Button
              onClick={() => setCartDrawerOpen(true)}
              className="gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Carrinho</span>
              {cartTotalCount > 0 && (
                <Badge variant="secondary" className="ml-1">
                  {cartTotalCount}
                </Badge>
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {errorBanner && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Erro</AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-4">
              <span>{errorBanner}</span>
              <Button size="sm" variant="neutral" onClick={fetchMenu}>
                <RefreshCw className="w-3.5 h-3.5" />
                Tentar novamente
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {settings && !settings.isOrderingOpen && (
          <Alert>
            <Clock className="h-4 w-4" />
            <AlertTitle>Bar fechado no momento</AlertTitle>
            <AlertDescription>
              Você pode consultar o cardápio, mas novos pedidos estão pausados.
            </AlertDescription>
          </Alert>
        )}

        <Tabs
          value={activeView}
          onValueChange={(v) => setActiveView(v as "MENU" | "TAB")}
          className="w-full"
        >
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="MENU" className="gap-2">
              <UtensilsCrossed className="w-4 h-4" />
              Cardápio
            </TabsTrigger>
            <TabsTrigger value="TAB" className="gap-2">
              <ReceiptText className="w-4 h-4" />
              Minha Comanda
              {pendingOrdersCount > 0 && (
                <Badge variant="secondary" className="ml-1">
                  {pendingOrdersCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {/* MENU TAB */}
          <TabsContent value="MENU" className="space-y-6 mt-6">
            {/* Category Filter */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
              <Button
                variant={selectedCategoryId === "ALL" ? "default" : "neutral"}
                size="sm"
                onClick={() => setSelectedCategoryId("ALL")}
              >
                Todos
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat.id}
                  variant={selectedCategoryId === cat.id ? "default" : "neutral"}
                  size="sm"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className="shrink-0"
                >
                  {stripEmojis(cat.name)}
                </Button>
              ))}
            </div>

            {visibleCategories.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="font-heading text-lg">
                    Nenhum item disponível no momento.
                  </p>
                </CardContent>
              </Card>
            ) : (
              visibleCategories.map((category) => (
                <section key={category.id} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl sm:text-2xl font-heading">
                      {stripEmojis(category.name)}
                    </h2>
                    <Badge variant="secondary">
                      {category.products.length}{" "}
                      {category.products.length === 1 ? "item" : "itens"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {category.products.map((product) => {
                      const qty = cart[product.id] || 0;
                      const imgUrl = resolveImageUrl(product.imageUrl);

                      return (
                        <Card
                          key={product.id}
                          className={`flex flex-col justify-between ${
                            !product.isAvailable ? "opacity-60" : ""
                          }`}
                        >
                          <div>
                            {imgUrl && (
                              <div className="w-full h-44 border-b-2 border-border overflow-hidden bg-background">
                                <img
                                  src={imgUrl}
                                  alt={product.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            )}
                            <CardHeader>
                              <div className="flex items-start justify-between gap-2">
                                <CardTitle className="text-lg">
                                  {product.name}
                                </CardTitle>
                                <Badge className="shrink-0 text-sm font-heading">
                                  {formatBRL(product.priceInCents)}
                                </Badge>
                              </div>
                              {product.description && (
                                <CardDescription>
                                  {product.description}
                                </CardDescription>
                              )}
                            </CardHeader>
                          </div>

                          <CardFooter className="pt-2">
                            {!product.isAvailable ? (
                              <Badge variant="secondary" className="w-full justify-center py-1.5">
                                Indisponível
                              </Badge>
                            ) : qty === 0 ? (
                              <Button
                                className="w-full"
                                disabled={settings ? !settings.isOrderingOpen : false}
                                onClick={() => updateCartQty(product.id, 1)}
                              >
                                <Plus className="w-4 h-4" />
                                Adicionar
                              </Button>
                            ) : (
                              <div className="flex items-center justify-between w-full gap-2">
                                <Button
                                  variant="neutral"
                                  size="icon"
                                  onClick={() => updateCartQty(product.id, -1)}
                                >
                                  <Minus className="w-4 h-4" />
                                </Button>
                                <span className="font-heading text-lg">
                                  {qty}
                                </span>
                                <Button
                                  size="icon"
                                  onClick={() => updateCartQty(product.id, 1)}
                                >
                                  <Plus className="w-4 h-4" />
                                </Button>
                              </div>
                            )}
                          </CardFooter>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </TabsContent>

          {/* TAB VIEW */}
          <TabsContent value="TAB" className="space-y-6 mt-6">
            {!tab ? (
              <Card>
                <CardHeader>
                  <CardTitle>Você ainda não abriu uma comanda</CardTitle>
                  <CardDescription>
                    Abra uma nova comanda com seu nome ou entre em uma comanda
                    existente usando o código de 4 dígitos.
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Button onClick={() => setShowSwitchModal(true)}>
                    <KeyRound className="w-4 h-4" />
                    Abrir / Entrar na Comanda
                  </Button>
                </CardFooter>
              </Card>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Summary & Pix */}
                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle>{tab.customerName}</CardTitle>
                        <Badge
                          variant={
                            tab.status === "OPEN" ? "default" : "secondary"
                          }
                        >
                          {tab.status === "OPEN" ? "Aberta" : "Fechada"}
                        </Badge>
                      </div>
                      <CardDescription>
                        Código da comanda:{" "}
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="inline-flex items-center gap-1 font-mono font-heading underline"
                        >
                          #{tab.accessCode}
                          {copiedCode ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex justify-between text-sm">
                        <span>Consumo</span>
                        <span className="font-heading">
                          {formatBRL(tab.totalConsumedInCents)}
                        </span>
                      </div>
                      {tab.totalPaidInCents > 0 && (
                        <div className="flex justify-between text-sm">
                          <span>Já pago</span>
                          <span className="font-heading">
                            -{formatBRL(tab.totalPaidInCents)}
                          </span>
                        </div>
                      )}
                      <Separator />
                      <div className="flex justify-between items-center text-lg font-heading">
                        <span>Total a pagar</span>
                        <span>{formatBRL(tab.remainingInCents)}</span>
                      </div>
                    </CardContent>
                    <CardFooter className="flex gap-2">
                      <Button
                        variant="neutral"
                        className="w-full"
                        onClick={() => fetchTab(tab.token)}
                      >
                        <RefreshCw className="w-4 h-4" />
                        Atualizar
                      </Button>
                    </CardFooter>
                  </Card>

                  {settings?.pixKey && tab.remainingInCents > 0 && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-lg">Pagar via Pix</CardTitle>
                        <CardDescription>
                          {settings.pixBeneficiary || settings.barName}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="p-3 rounded-base border-2 border-border bg-background font-mono text-xs break-all">
                          {settings.pixKey}
                        </div>
                        <Button className="w-full" onClick={handleCopyPix}>
                          {copiedPix ? (
                            <>
                              <Check className="w-4 h-4" />
                              Chave Pix copiada!
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              Copiar chave Pix
                            </>
                          )}
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Orders List */}
                <div className="lg:col-span-2 space-y-4">
                  <h2 className="text-xl font-heading">Pedidos da Comanda</h2>
                  {tab.orders.length === 0 ? (
                    <Card>
                      <CardContent className="py-10 text-center">
                        <p className="opacity-80">
                          Nenhum pedido feito ainda. Escolha algo no cardápio!
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    tab.orders.map((order) => (
                      <Card key={order.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-base">
                                Pedido às {formatTimeShort(order.createdAt)}
                              </CardTitle>
                              {order.status === "RECEIVED" && (
                                <Badge variant="default" className="gap-1">
                                  <Clock className="w-3 h-3" />
                                  Na fila
                                </Badge>
                              )}
                              {order.status === "DELIVERED" && (
                                <Badge variant="secondary" className="gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Entregue
                                </Badge>
                              )}
                              {order.status === "CANCELLED" && (
                                <Badge variant="secondary" className="gap-1">
                                  <XCircle className="w-3 h-3" />
                                  Cancelado
                                </Badge>
                              )}
                            </div>
                            <span className="font-heading">
                              {formatBRL(order.totalInCents)}
                            </span>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          {order.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex justify-between text-sm"
                            >
                              <span>
                                {item.quantity}x {item.productNameSnapshot}
                              </span>
                              <span className="font-mono">
                                {formatBRL(item.unitPriceInCents * item.quantity)}
                              </span>
                            </div>
                          ))}
                          {order.note && (
                            <p className="text-xs italic opacity-80 pt-1">
                              Obs: {order.note}
                            </p>
                          )}
                        </CardContent>
                        {order.status === "RECEIVED" && (
                          <CardFooter>
                            <Button
                              variant="neutral"
                              size="sm"
                              onClick={() => handleCancelOrder(order.id)}
                            >
                              Cancelar pedido
                            </Button>
                          </CardFooter>
                        )}
                      </Card>
                    ))
                  )}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Cart Sheet */}
      <Sheet open={cartDrawerOpen} onOpenChange={setCartDrawerOpen}>
        <SheetContent className="flex flex-col justify-between overflow-y-auto">
          <div className="space-y-4">
            <SheetHeader>
              <SheetTitle>Seu Carrinho</SheetTitle>
              <SheetDescription>
                Revise os itens antes de enviar para o balcão.
              </SheetDescription>
            </SheetHeader>

            {cartItems.length === 0 ? (
              <p className="text-sm opacity-80 py-8 text-center">
                Seu carrinho está vazio.
              </p>
            ) : (
              <div className="space-y-3">
                {cartItems.map(({ product, quantity }) => (
                  <Card key={product.id}>
                    <CardContent className="p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-heading text-sm truncate">
                          {product.name}
                        </p>
                        <p className="text-xs opacity-80">
                          {formatBRL(product.priceInCents * quantity)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="neutral"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => updateCartQty(product.id, -1)}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </Button>
                        <span className="font-heading text-sm w-5 text-center">
                          {quantity}
                        </span>
                        <Button
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => updateCartQty(product.id, 1)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}

                <div className="space-y-2 pt-2">
                  <Label htmlFor="order-note">Observação (opcional)</Label>
                  <Textarea
                    id="order-note"
                    placeholder="Ex: Sem gelo, bem passado, mesa 4..."
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {cartItems.length > 0 && (
            <div className="space-y-4 pt-4 border-t-2 border-border mt-4">
              <div className="flex justify-between items-center font-heading text-lg">
                <span>Total</span>
                <span>{formatBRL(cartTotalCents)}</span>
              </div>
              {!tab ? (
                <Button
                  className="w-full"
                  onClick={() => {
                    setCartDrawerOpen(false);
                    setShowSwitchModal(true);
                  }}
                >
                  Abrir comanda para pedir
                </Button>
              ) : (
                <Button
                  className="w-full"
                  disabled={submittingOrder}
                  onClick={handleSubmitOrder}
                >
                  {submittingOrder ? "Enviando..." : "Enviar Pedido"}
                </Button>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Onboarding / Switch Tab Dialog */}
      <Dialog open={showSwitchModal} onOpenChange={setShowSwitchModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {tab ? "Sua Comanda" : "Abrir ou Entrar na Comanda"}
            </DialogTitle>
            <DialogDescription>
              {tab
                ? `Conectado como ${tab.customerName} (#${tab.accessCode})`
                : "Crie uma nova comanda ou digite o código de 4 dígitos de uma comanda já aberta."}
            </DialogDescription>
          </DialogHeader>

          {tab && (
            <div className="space-y-3 pb-2">
              <Button
                variant="neutral"
                className="w-full"
                onClick={handleLeaveLocalTab}
              >
                <LogOut className="w-4 h-4" />
                Sair desta comanda neste dispositivo
              </Button>
              <Separator />
            </div>
          )}

          <Tabs
            value={onboardingMode}
            onValueChange={(v) => {
              setOnboardingMode(v as "NEW" | "JOIN");
              setAuthError(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="NEW">Nova Comanda</TabsTrigger>
              <TabsTrigger value="JOIN">Tenho Código</TabsTrigger>
            </TabsList>

            <TabsContent value="NEW" className="mt-4">
              <form onSubmit={handleCreateTab} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="customer-name">Seu nome ou apelido</Label>
                  <Input
                    id="customer-name"
                    placeholder="Ex: Gabriel"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                  />
                </div>
                {authError && (
                  <Alert variant="destructive">
                    <AlertDescription>{authError}</AlertDescription>
                  </Alert>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={authLoading}
                >
                  {authLoading ? "Abrindo..." : "Abrir Comanda"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="JOIN" className="mt-4">
              <form onSubmit={handleJoinTab} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="join-code">Código de 4 dígitos</Label>
                  <Input
                    id="join-code"
                    placeholder="Ex: 1234"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                  />
                </div>
                {authError && (
                  <Alert variant="destructive">
                    <AlertDescription>{authError}</AlertDescription>
                  </Alert>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={authLoading}
                >
                  {authLoading ? "Entrando..." : "Entrar na Comanda"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
}
