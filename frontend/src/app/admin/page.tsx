"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  ExternalLink,
  Lock,
  LogOut,
  ReceiptText,
  RefreshCw,
  Settings,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from "lucide-react";
import { API_URL, apiFetch } from "@/lib/api";
import {
  AdminTabsSummary,
  BarSettings,
  Category,
  Order,
  Tab,
} from "@/lib/types";
import { playCounterBell } from "@/lib/sound";
import { AdminQueueSection } from "@/components/admin/AdminQueueSection";
import { AdminTabsSection } from "@/components/admin/AdminTabsSection";
import { AdminMenuSection } from "@/components/admin/AdminMenuSection";
import { AdminSettingsSection } from "@/components/admin/AdminSettingsSection";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const STORAGE_ADMIN_TOKEN = "bar_fefe_admin_jwt";

type AdminSection = "QUEUE" | "TABS" | "MENU" | "SETTINGS";

export default function AdminDashboardPage() {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [pinInput, setPinInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeSection, setActiveSection] = useState<AdminSection>("QUEUE");
  const [sseConnected, setSseConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [settings, setSettings] = useState<BarSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [tabsSummary, setTabsSummary] = useState<AdminTabsSummary | null>(null);

  const soundEnabledRef = useRef(true);
  soundEnabledRef.current = soundEnabled;

  const fetchAllAdminData = useCallback(async (token: string) => {
    try {
      const [menuRes, ordersRes, tabsRes] = await Promise.all([
        apiFetch<{ settings: BarSettings; categories: Category[] }>("/api/menu"),
        apiFetch<{ orders: Order[] }>("/api/admin/orders?limit=200", {}, token),
        apiFetch<{ summary: AdminTabsSummary; tabs: Tab[] }>(
          "/api/admin/tabs",
          {},
          token
        ),
      ]);

      setSettings(menuRes.settings);
      setCategories(menuRes.categories);
      setOrders(ordersRes.orders);
      setTabs(tabsRes.tabs);
      setTabsSummary(tabsRes.summary);
    } catch (err: unknown) {
      if (
        err instanceof Error &&
        (err.message.includes("401") ||
          err.message.includes("Não autenticado"))
      ) {
        localStorage.removeItem(STORAGE_ADMIN_TOKEN);
        setAdminToken(null);
      }
    }
  }, []);

  // Verify saved JWT on startup
  useEffect(() => {
    const verify = async () => {
      const saved = localStorage.getItem(STORAGE_ADMIN_TOKEN);
      if (!saved) {
        setCheckingAuth(false);
        return;
      }
      try {
        await apiFetch("/api/admin/me", {}, saved);
        setAdminToken(saved);
        await fetchAllAdminData(saved);
      } catch {
        localStorage.removeItem(STORAGE_ADMIN_TOKEN);
        setAdminToken(null);
      } finally {
        setCheckingAuth(false);
      }
    };
    verify();
  }, [fetchAllAdminData]);

  // Realtime SSE stream for Admin
  useEffect(() => {
    if (!adminToken) return;

    const es = new EventSource(
      `${API_URL}/api/events?adminToken=${encodeURIComponent(adminToken)}`
    );

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data);
        if (event.type === "CONNECTED") {
          setSseConnected(true);
          return;
        }

        fetchAllAdminData(adminToken);

        if (event.type === "ORDER_CREATED" && soundEnabledRef.current) {
          playCounterBell();
        }
      } catch {
        // ignore
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchAllAdminData(adminToken);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      es.close();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [adminToken, fetchAllAdminData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const data = await apiFetch<{ token: string }>("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      localStorage.setItem(STORAGE_ADMIN_TOKEN, data.token);
      setAdminToken(data.token);
      setPinInput("");
      playCounterBell();
      await fetchAllAdminData(data.token);
    } catch (err: unknown) {
      setLoginError(
        err instanceof Error ? err.message : "Senha incorreta."
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(STORAGE_ADMIN_TOKEN);
    setAdminToken(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <Card className="p-6">
          <p className="font-heading text-sm">Verificando acesso ao balcão...</p>
        </Card>
      </div>
    );
  }

  // Login Screen
  if (!adminToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="w-full max-w-sm">
          <form onSubmit={handleLogin}>
            <CardHeader>
              <div className="w-12 h-12 rounded-base border-2 border-border bg-main flex items-center justify-center mb-2 shadow-shadow">
                <Lock className="w-6 h-6 text-main-foreground" />
              </div>
              <CardTitle className="text-xl">Painel do Balcão / Admin</CardTitle>
              <CardDescription>
                Digite o PIN/Senha configurado no servidor para gerenciar pedidos,
                contas e cardápio.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loginError && (
                <Alert variant="destructive">
                  <AlertDescription>{loginError}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-2">
                <Label htmlFor="admin-pin">PIN / Senha</Label>
                <Input
                  id="admin-pin"
                  type="password"
                  placeholder="Digite o PIN..."
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  autoFocus
                />
              </div>
            </CardContent>
            <CardFooter className="flex flex-col gap-3">
              <Button type="submit" className="w-full" disabled={loggingIn}>
                {loggingIn ? "Entrando..." : "Entrar no Painel"}
              </Button>
              <Link href="/" className="w-full">
                <Button variant="neutral" className="w-full" type="button">
                  Voltar para o Cardápio
                </Button>
              </Link>
            </CardFooter>
          </form>
        </Card>
      </div>
    );
  }

  const pendingOrdersCount = orders.filter(
    (o) => o.status === "RECEIVED"
  ).length;
  const openTabsCount = tabs.filter((t) => t.status === "OPEN").length;

  return (
    <div className="min-h-screen bg-background text-foreground pb-12">
      {/* Header */}
      <header className="border-b-2 border-border bg-secondary-background sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-base border-2 border-border shadow-shadow overflow-hidden shrink-0">
              <img
                src="/logo.jpg"
                alt="Bar do Fefe"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-heading">
                  {settings?.barName || "Bar do Fefe"} — Balcão
                </h1>
                <Badge
                  variant={sseConnected ? "default" : "secondary"}
                  className="gap-1"
                >
                  {sseConnected ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      Ao vivo
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      Reconectando
                    </>
                  )}
                </Badge>
              </div>
              <p className="text-xs opacity-80">
                Gerenciamento de pedidos, comandas e cardápio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant={soundEnabled ? "default" : "neutral"}
              size="sm"
              onClick={() => setSoundEnabled((v) => !v)}
            >
              <Bell className="w-4 h-4" />
              {soundEnabled ? "Som ligado" : "Som mudo"}
            </Button>
            <Button
              variant="neutral"
              size="sm"
              onClick={() => fetchAllAdminData(adminToken)}
            >
              <RefreshCw className="w-4 h-4" />
              Atualizar
            </Button>
            <Link href="/" target="_blank">
              <Button variant="neutral" size="sm" type="button">
                <ExternalLink className="w-4 h-4" />
                Ver Cardápio
              </Button>
            </Link>
            <Button variant="neutral" size="sm" onClick={handleLogout}>
              <LogOut className="w-4 h-4" />
              Sair
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Tabs
          value={activeSection}
          onValueChange={(v) => setActiveSection(v as AdminSection)}
          className="w-full"
        >
          <TabsList className="grid w-full max-w-2xl grid-cols-2 sm:grid-cols-4 h-auto">
            <TabsTrigger value="QUEUE" className="gap-2 py-2">
              <Bell className="w-4 h-4" />
              Fila
              {pendingOrdersCount > 0 && (
                <Badge variant="secondary">{pendingOrdersCount}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="TABS" className="gap-2 py-2">
              <ReceiptText className="w-4 h-4" />
              Comandas
              {openTabsCount > 0 && (
                <Badge variant="secondary">{openTabsCount}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="MENU" className="gap-2 py-2">
              <UtensilsCrossed className="w-4 h-4" />
              Cardápio
            </TabsTrigger>
            <TabsTrigger value="SETTINGS" className="gap-2 py-2">
              <Settings className="w-4 h-4" />
              Configurações
            </TabsTrigger>
          </TabsList>

          <TabsContent value="QUEUE" className="mt-6">
            <AdminQueueSection
              adminToken={adminToken}
              orders={orders}
              onRefresh={() => fetchAllAdminData(adminToken)}
            />
          </TabsContent>

          <TabsContent value="TABS" className="mt-6">
            <AdminTabsSection
              adminToken={adminToken}
              tabs={tabs}
              summary={tabsSummary}
              categories={categories}
              onRefresh={() => fetchAllAdminData(adminToken)}
            />
          </TabsContent>

          <TabsContent value="MENU" className="mt-6">
            <AdminMenuSection
              adminToken={adminToken}
              categories={categories}
              onRefresh={() => fetchAllAdminData(adminToken)}
            />
          </TabsContent>

          <TabsContent value="SETTINGS" className="mt-6">
            <AdminSettingsSection
              adminToken={adminToken}
              settings={settings}
              onRefresh={() => fetchAllAdminData(adminToken)}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
