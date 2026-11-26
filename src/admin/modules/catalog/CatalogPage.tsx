import {
  ArrowDown,
  ArrowUp,
  Edit3,
  ImagePlus,
  Layers,
  Plus,
  Search,
  Star,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { formatBRL } from '../../../utils/currency';
import { AdminEmptyState, AdminIntegrationBanner } from '../../components/ui/AdminEmptyState';
import { AdminModal, ConfirmDialog } from '../../components/ui/AdminModal';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useAdminStore } from '../../contexts/AdminStoreContext';
import {
  uploadProductImageToStorage,
  validateProductImageFile,
} from '../../services/supabaseClient';
import type { AdminCategory, AdminProduct } from '../../types';

export function CatalogPage() {
  const {
    mode,
    setMode,
    isLiveAuthenticated,
    categories,
    products,
    saveCategory,
    deleteCategory,
    reorderCategory,
    saveProduct,
    toggleProductAvailability,
    deleteProduct,
  } = useAdminStore();
  const { can } = useAdminAuth();

  const [tab, setTab] = useState<'products' | 'categories' | 'variants'>('products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Modal de Produto
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<AdminProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('25');
  const [prodCatId, setProdCatId] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('/images/products/hamburguer-martins-classico.webp');
  const [prodImagePath, setProdImagePath] = useState<string | null>(null);
  const [prodUploadingImg, setProdUploadingImg] = useState(false);
  const [prodImageError, setProdImageError] = useState<string | null>(null);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodOrder, setProdOrder] = useState(1);

  // Modal de Categoria
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<AdminCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catActive, setCatActive] = useState(true);

  // Confirmação de exclusão
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'product' | 'category';
    id: string;
    name: string;
  } | null>(null);

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, categoryFilter, search]);

  const productsWithCustomization = useMemo(
    () => products.filter((p) => p.variants.length > 0 || p.addonGroups.length > 0),
    [products]
  );

  function openNewProduct() {
    setEditingProd(null);
    setProdName('');
    setProdDesc('');
    setProdPrice('25.00');
    setProdCatId(categories[0]?.id ?? '');
    setProdImageUrl('/images/products/hamburguer-martins-classico.webp');
    setProdImagePath(null);
    setProdImageError(null);
    setProdFeatured(false);
    setProdAvailable(true);
    setProdOrder(products.length + 1);
    setProdModalOpen(true);
  }

  function openEditProduct(p: AdminProduct) {
    setEditingProd(p);
    setProdName(p.name);
    setProdDesc(p.description);
    setProdPrice(p.basePrice !== null ? String(p.basePrice) : '');
    setProdCatId(p.categoryId);
    setProdImageUrl(p.imageUrl);
    setProdImagePath(p.imagePath);
    setProdImageError(null);
    setProdFeatured(p.featured);
    setProdAvailable(p.isAvailable);
    setProdOrder(p.displayOrder);
    setProdModalOpen(true);
  }

  async function handleImageSelect(e: ChangeEvent<HTMLInputElement>) {
    setProdImageError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateProductImageFile(file);
    if (err) {
      setProdImageError(err);
      return;
    }

    if (mode === 'live' && isLiveAuthenticated) {
      setProdUploadingImg(true);
      try {
        const uploaded = await uploadProductImageToStorage(file, 'products');
        setProdImagePath(uploaded.path);
        setProdImageUrl(uploaded.publicUrl);
        showFeedback('Foto enviada com sucesso!');
      } catch (uploadErr) {
        setProdImageError(
          uploadErr instanceof Error ? uploadErr.message : 'Falha ao enviar imagem.'
        );
      } finally {
        setProdUploadingImg(false);
      }
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setProdImageUrl(previewUrl);
  }

  function handleSaveProduct() {
    const parsedPrice = prodPrice.trim() ? Number(prodPrice.replace(',', '.')) : null;
    if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      showFeedback('Informe um preço válido maior ou igual a zero.', true);
      return;
    }
    const slug = prodName
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    const res = saveProduct({
      id: editingProd?.id,
      categoryId: prodCatId || categories[0]?.id || '',
      name: prodName.trim(),
      slug: editingProd?.slug || slug,
      description: prodDesc.trim(),
      basePrice: parsedPrice,
      imagePath: prodImagePath ?? editingProd?.imagePath ?? null,
      imageUrl: prodImageUrl,
      isAvailable: prodAvailable,
      isActive: true,
      featured: prodFeatured,
      displayOrder: prodOrder,
      preparationTimeMinutes: editingProd?.preparationTimeMinutes ?? 15,
      variants: editingProd?.variants ?? [],
      addonGroups: editingProd?.addonGroups ?? [],
    });
    showFeedback(res.message, !res.ok);
    if (res.ok) setProdModalOpen(false);
  }

  function openCategoryModal(cat?: AdminCategory) {
    setEditingCat(cat ?? null);
    setCatName(cat?.name ?? '');
    setCatDesc(cat?.description ?? '');
    setCatActive(cat?.isActive ?? true);
    setCatModalOpen(true);
  }

  function handleSaveCategory() {
    const slug = catName
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const res = saveCategory({
      id: editingCat?.id,
      name: catName.trim(),
      slug: editingCat?.slug || slug,
      description: catDesc.trim() || null,
      imagePath: editingCat?.imagePath ?? null,
      imageUrl: editingCat?.imageUrl ?? '/images/products/hamburguer-martins-classico.webp',
      displayOrder: editingCat?.displayOrder ?? categories.length + 1,
      isActive: catActive,
    });
    showFeedback(res.message, !res.ok);
    if (res.ok) setCatModalOpen(false);
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.isError
              ? 'border-[#EF4444]/40 bg-[#EF4444]/15 text-red-200'
              : 'border-[#16C75B]/40 bg-[#16C75B]/15 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === 'live' && !isLiveAuthenticated && (
        <AdminIntegrationBanner
          isDemo={false}
          title={`Cardápio atual carregado (${products.length} produtos em ${categories.length} categorias)`}
          description="Você está visualizando os itens publicados da lanchonete. Entre com sua conta administrativa para editar preços, fotos ou disponibilidade."
          onSwitchDemo={() => setMode('demo')}
        />
      )}

      {/* Barra de abas e ação principal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#262626] bg-[#141414] p-1 text-xs font-semibold">
          {(
            [
              ['products', `Produtos (${products.length})`],
              ['categories', `Categorias (${categories.length})`],
              ['variants', `Variações & Adicionais (${productsWithCustomization.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === id
                  ? 'bg-[#FFC800] font-bold text-[#080808]'
                  : 'text-[#A5A5A5] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {can('catalog', 'create') && (
          <div className="flex gap-2">
            {tab === 'categories' ? (
              <button
                type="button"
                onClick={() => openCategoryModal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
              >
                <Plus className="h-4 w-4" />
                Nova Categoria
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewProduct}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
              >
                <Plus className="h-4 w-4" />
                Novo Produto
              </button>
            )}
          </div>
        )}
      </div>

      {/* ABA PRODUTOS */}
      {tab === 'products' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#242424] bg-[#161616] p-3.5 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7A7A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar produto ou ingrediente..."
                className="w-full rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] py-2 pl-9 pr-3 text-xs text-white focus:border-[#FFC800] focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-[#2B2B2B] bg-[#0F0F0F] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            >
              <option value="all">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <AdminEmptyState
              title="Nenhum produto encontrado"
              description="Tente alterar a busca ou o filtro de categoria."
              icon={<UtensilsCrossed className="h-6 w-6" />}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((prod) => {
                const displayPrice =
                  prod.variants.length > 0
                    ? `A partir de ${formatBRL(Math.min(...prod.variants.map((v) => v.price)))}`
                    : formatBRL(Number(prod.basePrice ?? 0));

                return (
                  <article
                    key={prod.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                      prod.isAvailable
                        ? 'border-[#262626] bg-[#161616] hover:border-[#3A3A3A]'
                        : 'border-[#242424] bg-[#121212] opacity-75'
                    }`}
                  >
                    <div className="flex gap-3">
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-[#2B2B2B]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate font-display text-sm font-bold text-white">
                            {prod.name}
                          </h3>
                          {prod.featured && (
                            <Star className="h-4 w-4 shrink-0 fill-[#FFC800] text-[#FFC800]" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#8E8E8E]">
                          {categoryMap.get(prod.categoryId) || 'Categoria'}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#A5A5A5]">
                          {prod.description || 'Sem descrição cadastrada.'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#222] pt-3">
                      <div>
                        <p className="font-display text-sm font-extrabold text-[#FFC800]">
                          {displayPrice}
                        </p>
                        {prod.variants.length > 0 && (
                          <p className="text-[10px] text-[#8E8E8E]">
                            {prod.variants.length} tamanhos •{' '}
                            {prod.addonGroups.reduce((a, g) => a + g.addons.length, 0)} adicionais
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!can('catalog', 'edit')}
                          onClick={() => {
                            const res = toggleProductAvailability(prod.id);
                            showFeedback(res.message, !res.ok);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            prod.isAvailable
                              ? 'bg-[#16C75B]/15 text-[#22E06B] hover:bg-[#16C75B]/25'
                              : 'bg-[#EF4444]/15 text-[#F87171] hover:bg-[#EF4444]/25'
                          }`}
                        >
                          {prod.isAvailable ? 'Disponível' : 'Pausado'}
                        </button>

                        {can('catalog', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEditProduct(prod)}
                            aria-label={`Editar ${prod.name}`}
                            className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#D4D4D4] hover:border-[#FFC800] hover:text-[#FFC800]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {can('catalog', 'delete') && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ type: 'product', id: prod.id, name: prod.name })
                            }
                            aria-label={`Excluir ${prod.name}`}
                            className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#8E8E8E] hover:border-[#EF4444] hover:text-[#F87171]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA CATEGORIAS */}
      {tab === 'categories' && (
        <div className="overflow-hidden rounded-2xl border border-[#262626] bg-[#161616]">
          <div className="divide-y divide-[#222]">
            {[...categories]
              .sort((a, b) => a.displayOrder - b.displayOrder)
              .map((cat, idx, arr) => {
                const count = products.filter((p) => p.categoryId === cat.id).length;
                return (
                  <div
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={cat.imageUrl}
                        alt={cat.name}
                        className="h-11 w-11 rounded-xl object-cover ring-1 ring-[#2B2B2B]"
                      />
                      <div>
                        <p className="text-sm font-bold text-white">
                          {cat.displayOrder}. {cat.name}
                        </p>
                        <p className="text-xs text-[#8E8E8E]">
                          {count} {count === 1 ? 'produto cadastrado' : 'produtos cadastrados'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          cat.isActive
                            ? 'bg-[#16C75B]/15 text-[#22E06B]'
                            : 'bg-[#262626] text-[#8E8E8E]'
                        }`}
                      >
                        {cat.isActive ? 'Ativa' : 'Inativa'}
                      </span>
                      {can('catalog', 'edit') && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => reorderCategory(cat.id, 'up')}
                            aria-label="Mover categoria para cima"
                            className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#A5A5A5] hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={() => reorderCategory(cat.id, 'down')}
                            aria-label="Mover categoria para baixo"
                            className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#A5A5A5] hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openCategoryModal(cat)}
                            className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#D4D4D4] hover:border-[#FFC800] hover:text-[#FFC800]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {can('catalog', 'delete') && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ type: 'category', id: cat.id, name: cat.name })
                          }
                          className="rounded-lg border border-[#2C2C2C] bg-[#1E1E1E] p-1.5 text-[#8E8E8E] hover:border-[#EF4444] hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ABA VARIAÇÕES & ADICIONAIS */}
      {tab === 'variants' && (
        <div className="space-y-4">
          {productsWithCustomization.length === 0 ? (
            <AdminEmptyState
              title="Nenhuma variação ou adicional configurado"
              description="Produtos com tamanhos ou adicionais aparecerão aqui."
              icon={<Layers className="h-6 w-6" />}
            />
          ) : (
            productsWithCustomization.map((prod) => (
              <div
                key={prod.id}
                className="rounded-2xl border border-[#262626] bg-[#161616] p-5 space-y-4"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={prod.imageUrl}
                    alt={prod.name}
                    className="h-12 w-12 rounded-xl object-cover"
                  />
                  <div>
                    <h3 className="font-display text-base font-bold text-white">{prod.name}</h3>
                    <p className="text-xs text-[#A5A5A5]">
                      Opções de tamanhos e adicionais disponíveis para os clientes no cardápio.
                    </p>
                  </div>
                </div>

                {prod.variants.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#FFC800]">
                      Variações / Tamanhos ({prod.variants.length})
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {prod.variants.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-[#282828] bg-[#111111] p-3 text-xs"
                        >
                          <p className="font-bold text-white">{v.name}</p>
                          <p className="mt-0.5 font-extrabold text-[#FFC800]">
                            {formatBRL(v.price)}
                          </p>
                          <p className="mt-1 text-[10px] text-[#16C75B]">
                            {v.isAvailable ? 'Disponível' : 'Indisponível'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {prod.addonGroups.map((grp) => (
                  <div key={grp.id}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#FFC800]">
                        Grupo: {grp.name}
                      </p>
                      <span className="rounded-full border border-[#2E2E2E] bg-[#111111] px-2.5 py-0.5 text-[11px] text-[#CFCFCF]">
                        Mín: {grp.minSelection} • Máx: {grp.maxSelection} •{' '}
                        {grp.isRequired ? 'Obrigatório' : 'Opcional'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {grp.addons.map((ad) => (
                        <div
                          key={ad.id}
                          className="flex items-center justify-between rounded-xl border border-[#262626] bg-[#111111] px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-white">{ad.name}</span>
                          <span className="font-bold text-[#FFC800]">+{formatBRL(ad.price)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Criar/Editar Produto com Upload Validado */}
      <AdminModal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProd ? `Editar Produto: ${editingProd.name}` : 'Novo Produto do Cardápio'}
        subtitle="Aceita fotos em JPG, PNG ou WebP de até 8 MB."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveProduct}
              className="rounded-xl bg-[#FFC800] px-5 py-2 text-xs font-extrabold text-[#080808] hover:bg-[#F4B900]"
            >
              Salvar Produto
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row">
            {/* Upload de Imagem */}
            <div className="w-full space-y-2 sm:w-44 shrink-0">
              <img
                src={prodImageUrl}
                alt="Pré-visualização do produto"
                className="h-36 w-full rounded-2xl border border-[#2B2B2B] object-cover"
              />
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FFC800]/40 bg-[#FFC800]/10 px-3 py-2 text-xs font-bold text-[#FFC800] hover:bg-[#FFC800] hover:text-[#080808]">
                <ImagePlus className="h-4 w-4" />
                {prodUploadingImg ? 'Enviando...' : 'Trocar Foto'}
                <input
                  type="file"
                  disabled={prodUploadingImg}
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => void handleImageSelect(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setProdImageUrl('/images/products/hamburguer-martins-classico.webp')}
                className="w-full text-center text-[11px] text-[#8E8E8E] hover:text-[#F87171]"
              >
                Restaurar padrão
              </button>
              {prodImageError && <p className="text-[11px] text-[#F87171]">{prodImageError}</p>}
            </div>

            <div className="flex-1 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Nome *</label>
                  <input
                    type="text"
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Categoria</label>
                  <select
                    value={prodCatId}
                    onChange={(e) => setProdCatId(e.target.value)}
                    className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                  Descrição / Ingredientes
                </label>
                <textarea
                  rows={3}
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                    Preço Base (R$)
                  </label>
                  <input
                    type="text"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="25.00"
                    className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">
                    Ordem de Exibição
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={prodOrder}
                    onChange={(e) => setProdOrder(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="inline-flex items-center gap-2 text-[#D4D4D4]">
                  <input
                    type="checkbox"
                    checked={prodAvailable}
                    onChange={(e) => setProdAvailable(e.target.checked)}
                    className="h-4 w-4 accent-[#FFC800]"
                  />
                  Disponível para pedidos
                </label>
                <label className="inline-flex items-center gap-2 text-[#D4D4D4]">
                  <input
                    type="checkbox"
                    checked={prodFeatured}
                    onChange={(e) => setProdFeatured(e.target.checked)}
                    className="h-4 w-4 accent-[#FFC800]"
                  />
                  Destaque na vitrine
                </label>
              </div>
            </div>
          </div>
        </div>
      </AdminModal>

      {/* Modal Categoria */}
      <AdminModal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Editar Categoria' : 'Nova Categoria'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="rounded-xl border border-[#2E2E2E] bg-[#1A1A1A] px-4 py-2 text-xs text-[#D4D4D4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveCategory}
              className="rounded-xl bg-[#FFC800] px-4 py-2 text-xs font-extrabold text-[#080808]"
            >
              Salvar
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Nome *</label>
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] px-3 py-2 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#CFCFCF]">Descrição</label>
            <textarea
              rows={2}
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full rounded-xl border border-[#2B2B2B] bg-[#0D0D0D] p-2.5 text-xs text-white focus:border-[#FFC800] focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D4]">
            <input
              type="checkbox"
              checked={catActive}
              onChange={(e) => setCatActive(e.target.checked)}
              className="h-4 w-4 accent-[#FFC800]"
            />
            Categoria ativa no cardápio
          </label>
        </div>
      </AdminModal>

      {/* Confirmação de exclusão */}
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          const res =
            confirmDelete.type === 'product'
              ? deleteProduct(confirmDelete.id)
              : deleteCategory(confirmDelete.id);
          showFeedback(res.message, !res.ok);
        }}
        title={`Excluir ${confirmDelete?.type === 'product' ? 'produto' : 'categoria'}?`}
        description={`Tem certeza que deseja excluir "${confirmDelete?.name}"? Esta ação ficará registrada na auditoria.`}
        confirmLabel="Sim, Excluir"
        variant="danger"
      />
    </div>
  );
}
