"use client";

import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Printer, Save } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { BarSettings } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  settings: BarSettings | null;
  adminToken: string;
  onRefresh: () => Promise<void>;
}

export function AdminSettingsSection({
  settings,
  adminToken,
  onRefresh,
}: Props) {
  const [barName, setBarName] = useState("");
  const [eventSubtitle, setEventSubtitle] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [pixBeneficiary, setPixBeneficiary] = useState("");
  const [isOrderingOpen, setIsOrderingOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [qrUrl, setQrUrl] = useState("");

  useEffect(() => {
    if (settings) {
      setBarName(settings.barName);
      setEventSubtitle(settings.eventSubtitle);
      setPixKey(settings.pixKey);
      setPixBeneficiary(settings.pixBeneficiary);
      setIsOrderingOpen(settings.isOrderingOpen);
    }
  }, [settings]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setQrUrl(window.location.origin);
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(
        "/api/admin/settings",
        {
          method: "PUT",
          body: JSON.stringify({
            barName: barName.trim() || "Bar do Fefe",
            eventSubtitle: eventSubtitle.trim(),
            pixKey: pixKey.trim(),
            pixBeneficiary: pixBeneficiary.trim(),
            isOrderingOpen,
          }),
        },
        adminToken
      );
      await onRefresh();
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch (err: unknown) {
      alert(
        err instanceof Error ? err.message : "Erro ao salvar configurações."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="no-print">
        <form onSubmit={handleSave}>
          <CardHeader>
            <CardTitle>Configurações do Bar & Pix</CardTitle>
            <CardDescription>
              Essas informações atualizam na hora na tela de todos os
              convidados.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bar-name">Nome do Bar</Label>
              <Input
                id="bar-name"
                value={barName}
                onChange={(e) => setBarName(e.target.value)}
                placeholder="Bar do Fefe"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-subtitle">Subtítulo / Evento</Label>
              <Input
                id="event-subtitle"
                value={eventSubtitle}
                onChange={(e) => setEventSubtitle(e.target.value)}
                placeholder="Cardápio & Comanda Digital"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pix-key">Chave Pix</Label>
              <Input
                id="pix-key"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CPF, e-mail, telefone ou chave aleatória"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pix-beneficiary">Nome do Recebedor (Pix)</Label>
              <Input
                id="pix-beneficiary"
                value={pixBeneficiary}
                onChange={(e) => setPixBeneficiary(e.target.value)}
                placeholder="Ex: Felipe Silva"
              />
            </div>

            <div className="flex items-center justify-between p-3 rounded-base border-2 border-border bg-background">
              <div>
                <p className="font-heading text-sm">Pedidos abertos</p>
                <p className="text-xs opacity-75">
                  Permite que convidados enviem novos pedidos
                </p>
              </div>
              <input
                type="checkbox"
                checked={isOrderingOpen}
                onChange={(e) => setIsOrderingOpen(e.target.checked)}
                className="w-5 h-5 accent-main cursor-pointer"
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full" disabled={saving}>
              {savedOk ? (
                <>
                  <Check className="w-4 h-4" />
                  Salvo!
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  {saving ? "Salvando..." : "Salvar Configurações"}
                </>
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>QR Code do Cardápio</CardTitle>
          <CardDescription>
            Imprima e coloque nas mesas para os convidados acessarem.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4">
          {qrUrl && (
            <a
              href={qrUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Abrir cardápio digital"
              className="print-only-qr block p-4 bg-white border-2 border-border rounded-base shadow-shadow cursor-pointer touch-manipulation active:translate-y-0.5 transition-transform"
            >
              <QRCodeSVG value={qrUrl} size={200} />
            </a>
          )}
          <p className="font-mono text-xs break-all text-center opacity-80">
            {qrUrl}
          </p>
        </CardContent>
        <CardFooter className="no-print">
          <Button
            variant="neutral"
            className="w-full"
            onClick={() => window.print()}
          >
            <Printer className="w-4 h-4" />
            Imprimir QR Code
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
