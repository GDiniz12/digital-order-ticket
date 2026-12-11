"use client";

import React, { useState } from "react";
import {
  Edit3,
  FolderPlus,
  ImagePlus,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
import {
  API_URL,
  apiFetch,
  formatBRL,
  parseBRLToCents,
  resolveImageUrl,
} from "@/lib/api";
import { Category, Product } from "@/lib/types";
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
import {
  Dialog,
  DialogContent,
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

interface Props {
  categories: Category[];
  adminToken: string;
  onRefresh: () => Promise<void>;
}

export function AdminMenuSection({ categories, adminToken, onRefresh }: Props) {
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);

  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodCategoryId, setProdCategoryId] = useState("");
  const [prodName, setProdName] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodPriceStr, setProdPriceStr] = useState("");
  const [prodImageUrl, setProdImageUrl] = useState("");
  const [prodAvailable, setProdAvailable] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const openNewCategory = () => {
    setEditingCategory(null);
    setCategoryName("");
    setShowCategoryModal(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCategoryName(cat.name);
    setShowCategoryModal(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim()) return;
    setSavingCategory(true);
    try {
      if (editingCategory) {
        await apiFetch(
          `/api/admin/categories/${editingCategory.id}`,
          {
            method: "PUT",
            body: JSON.stringify({ name: categoryName.trim() }),
          },
          adminToken
        );
      } else {
        await apiFetch(
          "/api/admin/categories",
          {
            method: "POST",
            body: JSON.stringify({ name: categoryName.trim() }),
          },
          adminToken
        );
      }
      setShowCategoryModal(false);
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao salvar categoria.");
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!confirm(`Excluir a categoria "${cat.name}" e todos os seus itens?`))
      return;
    try {
      await apiFetch(
        `/api/admin/categories/${cat.id}`,
        { method: "DELETE" },
        adminToken
      );
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao excluir categoria.");
    }
  };

  const openNewProduct = (categoryId: string) => {
    setEditingProduct(null);
    setProdCategoryId(categoryId);
    setProdName("");
    setProdDescription("");
    setProdPriceStr("");
    setProdImageUrl("");
    setProdAvailable(true);
    setShowProductModal(true);
  };

  const openEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setProdCategoryId(prod.categoryId);
    setProdName(prod.name);
    setProdDescription(prod.description || "");
    setProdPriceStr((prod.priceInCents / 100).toFixed(2).replace(".", ","));
    setProdImageUrl(prod.imageUrl || "");
    setProdAvailable(prod.isAvailable);
    setShowProductModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch(`${API_URL}/api/admin/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: formData,
      });
      if (!res.ok) throw new Error("Erro ao enviar imagem.");
      const data = await res.json();
      setProdImageUrl(data.imageUrl || data.url || "");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro no upload.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || !prodCategoryId) return;
    setSavingProduct(true);
    try {
      const payload = {
        categoryId: prodCategoryId,
        name: prodName.trim(),
        description: prodDescription.trim() || undefined,
        priceInCents: parseBRLToCents(prodPriceStr),
        imageUrl: prodImageUrl || undefined,
        isAvailable: prodAvailable,
      };
      if (editingProduct) {
        await apiFetch(
          `/api/admin/products/${editingProduct.id}`,
          { method: "PUT", body: JSON.stringify(payload) },
          adminToken
        );
      } else {
        await apiFetch(
          "/api/admin/products",
          { method: "POST", body: JSON.stringify(payload) },
          adminToken
        );
      }
      setShowProductModal(false);
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao salvar produto.");
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProduct = async (prod: Product) => {
    try {
      await apiFetch(
        `/api/admin/products/${prod.id}`,
        {
          method: "PUT",
          body: JSON.stringify({ isAvailable: !prod.isAvailable }),
        },
        adminToken
      );
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao atualizar produto.");
    }
  };

  const handleDeleteProduct = async (prod: Product) => {
    if (!confirm(`Excluir "${prod.name}"?`)) return;
    try {
      await apiFetch(
        `/api/admin/products/${prod.id}`,
        { method: "DELETE" },
        adminToken
      );
      await onRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Erro ao excluir produto.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-heading">Categorias & Produtos</h2>
        <Button onClick={openNewCategory}>
          <FolderPlus className="w-4 h-4" />
          Nova Categoria
        </Button>
      </div>

      {categories.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="font-heading text-lg">
              Nenhuma categoria cadastrada ainda.
            </p>
          </CardContent>
        </Card>
      ) : (
        categories.map((cat) => (
          <Card key={cat.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CardTitle>{cat.name}</CardTitle>
                  <Badge variant="secondary">{cat.products.length} itens</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => openNewProduct(cat.id)}>
                    <Plus className="w-4 h-4" />
                    Novo Produto
                  </Button>
                  <Button
                    variant="neutral"
                    size="icon"
                    onClick={() => openEditCategory(cat)}
                  >
                    <Edit3 className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="neutral"
                    size="icon"
                    onClick={() => handleDeleteCategory(cat)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {cat.products.length === 0 ? (
                <p className="text-sm opacity-75">
                  Nenhum produto nesta categoria.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {cat.products.map((prod) => {
                    const imgUrl = resolveImageUrl(prod.imageUrl);
                    return (
                      <Card
                        key={prod.id}
                        className={`flex flex-col justify-between ${
                          !prod.isAvailable ? "opacity-60" : ""
                        }`}
                      >
                        <div>
                          {imgUrl && (
                            <div className="w-full h-32 border-b-2 border-border overflow-hidden bg-background">
                              <img
                                src={imgUrl}
                                alt={prod.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <CardTitle className="text-base">
                                {prod.name}
                              </CardTitle>
                              <Badge>{formatBRL(prod.priceInCents)}</Badge>
                            </div>
                            {prod.description && (
                              <CardDescription className="text-xs">
                                {prod.description}
                              </CardDescription>
                            )}
                          </CardHeader>
                        </div>
                        <CardFooter className="flex gap-2 pt-2">
                          <Button
                            variant="neutral"
                            size="sm"
                            className="flex-1"
                            onClick={() => handleToggleProduct(prod)}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {prod.isAvailable ? "Pausar" : "Ativar"}
                          </Button>
                          <Button
                            variant="neutral"
                            size="icon"
                            onClick={() => openEditProduct(prod)}
                          >
                            <Edit3 className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="neutral"
                            size="icon"
                            onClick={() => handleDeleteProduct(prod)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </CardFooter>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}

      {/* Category Dialog */}
      <Dialog open={showCategoryModal} onOpenChange={setShowCategoryModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCategory ? "Editar Categoria" : "Nova Categoria"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveCategory} className="space-y-4">
            <div className="space-y-2">
              <Label>Nome da categoria</Label>
              <Input
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="Ex: Cervejas, Drinks, Porções..."
              />
            </div>
            <Button type="submit" className="w-full" disabled={savingCategory}>
              {savingCategory ? "Salvando..." : "Salvar"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Product Dialog */}
      <Dialog open={showProductModal} onOpenChange={setShowProductModal}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingProduct ? "Editar Produto" : "Novo Produto"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProduct} className="space-y-4">
            <div className="space-y-1">
              <Label>Categoria</Label>
              <Select value={prodCategoryId} onValueChange={setProdCategoryId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Nome do produto</Label>
              <Input
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Ex: Heineken 600ml"
              />
            </div>

            <div className="space-y-1">
              <Label>Descrição (opcional)</Label>
              <Textarea
                value={prodDescription}
                onChange={(e) => setProdDescription(e.target.value)}
                placeholder="Ex: Trincando de gelada"
              />
            </div>

            <div className="space-y-1">
              <Label>Preço (R$)</Label>
              <Input
                value={prodPriceStr}
                onChange={(e) => setProdPriceStr(e.target.value)}
                placeholder="18,00"
              />
            </div>

            <div className="space-y-2">
              <Label>Foto (opcional)</Label>
              <div className="flex items-center gap-2">
                <Input
                  value={prodImageUrl}
                  onChange={(e) => setProdImageUrl(e.target.value)}
                  placeholder="URL da imagem ou faça upload"
                />
                <label className="cursor-pointer shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-base border-2 border-border bg-secondary-background text-foreground shadow-shadow font-base text-sm hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none transition-all">
                  <ImagePlus className="w-4 h-4" />
                  <span>{uploadingImage ? "..." : "Upload"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </label>
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={savingProduct}>
              {savingProduct ? "Salvando..." : "Salvar Produto"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
