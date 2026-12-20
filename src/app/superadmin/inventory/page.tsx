'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  InventoryBalance,
  Store,
  StockMovement,
  StockMovementType,
  StockAdjustmentRequest,
} from '@/types/domain';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { formatDateTimeJakarta, formatProductUnit } from '@/lib/formatters';
import {
  Boxes,
  Search,
  Filter,
  History,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Sparkles,
  Barcode,
  CheckCheck,
  XCircle,
  Clock,
  ShieldCheck,
  CheckCircle,
} from 'lucide-react';

type StockFilterSort = 'ALL' | 'ASC' | 'DESC' | 'NEED_RESTOCK' | 'SAFE';

function SuperAdminInventoryContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'approvals' ? 'approvals' : 'inventory';
  const initialStoreId = searchParams.get('storeId') || '';

  const [activeTab, setActiveTab] = useState<'inventory' | 'approvals'>(initialTab);
  const [balances, setBalances] = useState<InventoryBalance[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [adjustmentRequests, setAdjustmentRequests] = useState<StockAdjustmentRequest[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(initialStoreId);
  const [stockFilter, setStockFilter] = useState<StockFilterSort>('ALL');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);

  // Modal Kartu Stok (Read-Only Movement Ledger)
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [activeItemForMovement, setActiveItemForMovement] = useState<InventoryBalance | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [movementsPage, setMovementsPage] = useState(1);
  const movementsPageSize = 25;

  // Approval / Rejection state
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [selectedReqToReject, setSelectedReqToReject] = useState<StockAdjustmentRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'approvals' || tabParam === 'inventory') {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    loadData();
  }, [selectedStoreId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const storeParam = selectedStoreId ? `?storeId=${selectedStoreId}` : '';
      const [balRes, storeRes, adjRes] = await Promise.all([
        fetch(`/api/inventory${storeParam}`).then((r) => r.json()),
        fetch('/api/stores').then((r) => r.json()),
        fetch('/api/inventory/adjustments').then((r) => r.json()),
      ]);
      const balData = balRes?.data || balRes?.balances || [];
      const storeData = storeRes?.data || storeRes?.stores || [];
      const adjData = adjRes?.data || [];
      setBalances(Array.isArray(balData) ? balData : []);
      setStores(Array.isArray(storeData) ? storeData : []);
      setAdjustmentRequests(Array.isArray(adjData) ? adjData : []);
    } catch (e) {
      console.error('Failed to load superadmin inventory:', e);
    } finally {
      setLoading(false);
    }
  };

  const getUnit = (prod?: any) => formatProductUnit(prod);

  const getBufferState = (item: InventoryBalance): 'OUT' | 'LOW' | 'SAFE' => {
    const minAlert = item.product?.min_stock_alert || 5;
    if (item.quantity === 0) return 'OUT';
    if (item.quantity <= minAlert) return 'LOW';
    return 'SAFE';
  };

  const filteredBalances = balances
    .filter((b) => {
      const state = getBufferState(b);
      if (stockFilter === 'NEED_RESTOCK' && state === 'SAFE') return false;
      if (stockFilter === 'SAFE' && state !== 'SAFE') return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const prodName = b.product?.name.toLowerCase() || '';
      const sku = b.product?.sku.toLowerCase() || '';
      const barcode = b.product?.barcode?.toLowerCase() || '';
      return prodName.includes(q) || sku.includes(q) || barcode.includes(q);
    })
    .sort((a, b) => {
      if (stockFilter === 'ASC') return a.quantity - b.quantity;
      if (stockFilter === 'DESC') return b.quantity - a.quantity;
      return 0;
    });

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedStoreId, stockFilter, search, pageSize]);

  const stats = {
    total: balances.length,
    out: balances.filter((b) => getBufferState(b) === 'OUT').length,
    low: balances.filter((b) => getBufferState(b) === 'LOW').length,
    safe: balances.filter((b) => getBufferState(b) === 'SAFE').length,
  };

  const pendingAdjustmentsCount = adjustmentRequests.filter((r) => r.status === 'PENDING_APPROVAL').length;

  const openMovements = async (item: InventoryBalance) => {
    setActiveItemForMovement(item);
    setMovementsPage(1);
    setIsMovementModalOpen(true);
    setLoadingMovements(true);
    try {
      const res = await fetch(
        `/api/inventory/movements?storeId=${item.store_id}&productId=${item.product_id}`
      ).then((r) => r.json());
      setMovements(Array.isArray(res?.data) ? res.data : []);
    } catch (e) {
      console.error('Failed to load movements:', e);
    } finally {
      setLoadingMovements(false);
    }
  };

  const handleApproveAdjustment = async (req: StockAdjustmentRequest) => {
    const unit = getUnit(req.product);
    const diff = req.requested_quantity - req.system_quantity_snapshot;
    if (
      !confirm(
        `OTORISASI SUPER ADMIN:\nSetujui penyesuaian stok ${req.request_number}?\n\nProduk: ${req.product?.name}\nLokasi: ${req.store?.name}\nStok Sistem: ${req.system_quantity_snapshot} ${unit} -> ${req.requested_quantity} ${unit} (${diff > 0 ? '+' : ''}${diff} ${unit})\n\nSaldo stok akan langsung diperbarui.`
      )
    ) {
      return;
    }

    setActionLoadingId(req.id);
    try {
      const res = await fetch(`/api/inventory/adjustments/${req.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved_by: 'Super Admin Kendal (Owner)' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal menyetujui penyesuaian.');
      window.dispatchEvent(new Event('bb-notifications-refresh'));
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menyetujui penyesuaian.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenReject = (req: StockAdjustmentRequest) => {
    setSelectedReqToReject(req);
    setRejectionReason('');
    setIsRejectModalOpen(true);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReqToReject) return;
    setActionLoadingId(selectedReqToReject.id);
    try {
      const res = await fetch(`/api/inventory/adjustments/${selectedReqToReject.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: rejectionReason.trim() || 'Ditolak oleh Super Admin',
          rejected_by: 'Super Admin Kendal (Owner)',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal menolak penyesuaian.');
      setIsRejectModalOpen(false);
      window.dispatchEvent(new Event('bb-notifications-refresh'));
      await loadData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal menolak penyesuaian.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const getMovementBadge = (type: StockMovementType) => {
    switch (type) {
      case 'PURCHASE_RECEIPT':
        return <Badge variant="emerald" size="sm">Penerimaan Supplier</Badge>;
      case 'TRANSFER_IN':
        return <Badge variant="blue" size="sm">Mutasi Masuk</Badge>;
      case 'TRANSFER_OUT':
        return <Badge variant="amber" size="sm">Mutasi Keluar</Badge>;
      case 'SALE':
        return <Badge variant="rose" size="sm">Penjualan Kasir</Badge>;
      case 'SALE_RETURN':
        return <Badge variant="emerald" size="sm">Retur Penjualan</Badge>;
      case 'ADJUSTMENT':
        return <Badge variant="gold" size="sm">Penyesuaian Fisik</Badge>;
      case 'STOCK_OPNAME':
        return <Badge variant="slate" size="sm">Stock Opname</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Boxes className="w-5 h-5 text-[#D4AF37]" />
            <span>Cek Stok & Restok per Cabang</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Pemantauan saldo persediaan dan status buffer restok Gudang Pusat & 3 Cabang (mode pantau tanpa mengubah saldo), serta persetujuan adjustment Logistik.
          </p>
        </div>
        <Button variant="secondary" onClick={loadData} className="border-slate-800">
          <RefreshCw className="w-4 h-4 mr-1.5" />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setActiveTab('inventory')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'inventory'
              ? 'bg-[#D4AF37] text-black shadow-sm'
              : 'bg-[#0F172A] text-slate-300 border border-slate-800 hover:border-slate-700'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>Cek Stok & Restok Cabang</span>
        </button>
        <button
          onClick={() => setActiveTab('approvals')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'approvals'
              ? 'bg-[#D4AF37] text-black shadow-sm'
              : 'bg-[#0F172A] text-slate-300 border border-slate-800 hover:border-slate-700'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Persetujuan Adjustment Logistik</span>
          {pendingAdjustmentsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
              {pendingAdjustmentsCount}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'inventory' ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card bordered className="bg-[#0F172A]/80 p-3.5">
              <div className="text-[11px] text-slate-400">Total Catatan Stok</div>
              <div className="text-xl font-bold text-white mt-1">{stats.total}</div>
            </Card>
            <Card bordered className="bg-rose-950/20 border-rose-500/30 p-3.5">
              <div className="text-[11px] text-rose-300">Stok Habis (0)</div>
              <div className="text-xl font-bold text-rose-400 mt-1">{stats.out}</div>
            </Card>
            <Card bordered className="bg-amber-950/20 border-amber-500/30 p-3.5">
              <div className="text-[11px] text-amber-300">Menipis (Perlu Restok)</div>
              <div className="text-xl font-bold text-amber-400 mt-1">{stats.low}</div>
            </Card>
            <Card bordered className="bg-emerald-950/20 border-emerald-500/30 p-3.5">
              <div className="text-[11px] text-emerald-300">Aman / Surplus</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">{stats.safe}</div>
            </Card>
          </div>

          {/* Filter and Store Selector */}
          <Card bordered className="bg-[#0F172A]/80 p-4">
            <div className="flex flex-col md:flex-row items-center gap-3">
              <div className="w-full md:w-80">
                <Input
                  placeholder="Cari parfum, SKU, atau barcode..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <Filter className="w-4 h-4 text-slate-500 shrink-0" />
                <select
                  value={selectedStoreId}
                  onChange={(e) => setSelectedStoreId(e.target.value)}
                  className="bg-[#162036] border border-[#1E293B] rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#D4AF37] w-full md:w-72"
                >
                  <option value="">Semua Lokasi (Gudang & 3 Cabang)</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code}) - {s.type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <select
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value as StockFilterSort)}
                  className="bg-[#162036] border border-[#1E293B] rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#D4AF37] w-full md:w-64"
                >
                  <option value="ALL">Semua Kondisi Stok (Default)</option>
                  <option value="ASC">Stok Tersedikit - Terbanyak</option>
                  <option value="DESC">Stok Terbanyak - Tersedikit</option>
                  <option value="NEED_RESTOCK">Perlu Restok (Habis & Menipis)</option>
                  <option value="SAFE">Aman / Surplus</option>
                </select>
              </div>
            </div>
          </Card>

          {/* Balances Table (Read-Only) */}
          <Card bordered className="bg-[#0F172A]/90 overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-800">
              <CardTitle className="text-sm font-semibold">Tabel Saldo Persediaan & Status Restok</CardTitle>
              <CardDescription className="text-xs text-slate-400">
                Menampilkan {filteredBalances.length} catatan saldo produk per lokasi (mode pantau read-only).
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-400">Memuat saldo persediaan...</div>
              ) : filteredBalances.length === 0 ? (
                <div className="py-16 px-4 text-center space-y-2">
                  <Boxes className="w-8 h-8 text-slate-500 mx-auto" />
                  <div className="text-sm font-bold text-white">Tidak ada data yang cocok dengan filter</div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#162036] text-slate-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-4">Produk Parfum</th>
                        <th className="py-3 px-4">Lokasi Cabang / Gudang</th>
                        <th className="py-3 px-4">SKU & Barcode</th>
                        <th className="py-3 px-4">Saldo Stok</th>
                        <th className="py-3 px-4">Batas Min. Buffer</th>
                        <th className="py-3 px-4">Kondisi Buffer</th>
                        <th className="py-3 px-4 text-right">Aksi Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-slate-300">
                      {filteredBalances
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((item) => {
                        const minAlert = item.product?.min_stock_alert || 5;
                        const state = getBufferState(item);

                        return (
                          <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                                <span>{item.product?.name}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {item.product?.scent_type} ({item.product?.size_ml} ml)
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="font-medium text-slate-200">{item.store?.name}</div>
                              <div className="text-[10px] font-mono text-[#D4AF37]">
                                {item.store?.code}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 font-mono">
                              <div className="text-[#E5C365] font-medium">{item.product?.sku}</div>
                              {item.product?.barcode && (
                                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                                  <Barcode className="w-3 h-3" />
                                  <span>{item.product?.barcode}</span>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 font-bold text-sm text-white">
                              <span>{item.quantity}</span>{' '}
                              <span className="text-xs text-slate-500 font-normal">{getUnit(item.product)}</span>
                            </td>

                            <td className="py-3.5 px-4 font-mono text-slate-300">
                              {minAlert} {getUnit(item.product)}
                            </td>

                            <td className="py-3.5 px-4">
                              {state === 'OUT' ? (
                                <Badge variant="rose" size="sm">
                                  Stok Habis (0)
                                </Badge>
                              ) : state === 'LOW' ? (
                                <Badge variant="amber" size="sm">
                                  Menipis (Perlu Restock)
                                </Badge>
                              ) : (
                                <Badge variant="emerald" size="sm">
                                  Aman / Surplus
                                </Badge>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-right">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openMovements(item)}
                                title="Lihat Buku Besar Kartu Stok"
                              >
                                <History className="w-3.5 h-3.5 mr-1" />
                                <span>Kartu Stok</span>
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!loading && filteredBalances.length > 0 && (
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredBalances.length}
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  pageSizeOptions={[25, 50, 100]}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setCurrentPage(1);
                  }}
                  itemLabel="catatan stok"
                />
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        /* TAB 2: Persetujuan Adjustment Logistik */
        <Card bordered className="bg-[#0F172A]/90 overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-800">
            <CardTitle className="text-sm font-semibold">
              Daftar Pengajuan Penyesuaian Stok dari Logistik
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Setiap penyesuaian stok fisik oleh Logistik baru akan mengubah saldo setelah disetujui Super Admin.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-400">Memuat pengajuan...</div>
            ) : adjustmentRequests.length === 0 ? (
              <div className="py-16 px-4 text-center space-y-2">
                <CheckCircle className="w-8 h-8 text-emerald-500/70 mx-auto" />
                <div className="text-sm font-bold text-white">Belum ada pengajuan penyesuaian stok</div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#162036] text-slate-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4">No. Pengajuan</th>
                      <th className="py-3 px-4">Produk & Lokasi</th>
                      <th className="py-3 px-4">Perubahan Diajukan</th>
                      <th className="py-3 px-4">Alasan</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Otorisasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-slate-300">
                    {adjustmentRequests.map((req) => {
                      const unit = getUnit(req.product);
                      const diff = req.requested_quantity - req.system_quantity_snapshot;
                      return (
                        <tr key={req.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-mono font-bold text-[#E5C365]">{req.request_number}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {formatDateTimeJakarta(req.requested_at)}
                            </div>
                            <div className="text-[10px] text-slate-500">Oleh: {req.requested_by || 'Logistik'}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-white">{req.product?.name || req.product_id}</div>
                            <div className="text-[11px] text-slate-400">{req.store?.name || req.store_id}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono">
                            <div className="text-slate-300">
                              {req.system_quantity_snapshot} {unit} &rarr;{' '}
                              <span className="font-bold text-white">{req.requested_quantity} {unit}</span>
                            </div>
                            <div className={`text-[11px] font-bold ${diff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              Selisih: {diff > 0 ? `+${diff}` : diff} {unit}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 max-w-xs">
                            <div className="text-slate-200">{req.notes}</div>
                            {req.rejection_reason && (
                              <div className="text-[10px] text-rose-300 mt-1">
                                Alasan tolak: {req.rejection_reason}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {req.status === 'PENDING_APPROVAL' ? (
                              <Badge variant="amber" size="sm">
                                <Clock className="w-3 h-3 mr-1 inline" />
                                Menunggu Approval
                              </Badge>
                            ) : req.status === 'APPROVED' ? (
                              <Badge variant="emerald" size="sm">
                                Disetujui
                              </Badge>
                            ) : (
                              <Badge variant="rose" size="sm">
                                Ditolak
                              </Badge>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {req.status === 'PENDING_APPROVAL' ? (
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                                  isLoading={actionLoadingId === req.id}
                                  onClick={() => handleApproveAdjustment(req)}
                                >
                                  <CheckCheck className="w-3.5 h-3.5 mr-1" />
                                  <span>Setujui</span>
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="bg-rose-950/40 text-rose-300 border-rose-800/60 hover:bg-rose-900/50"
                                  isLoading={actionLoadingId === req.id}
                                  onClick={() => handleOpenReject(req)}
                                >
                                  <XCircle className="w-3.5 h-3.5 mr-1" />
                                  <span>Tolak</span>
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400">
                                {req.approved_by || req.rejected_by || 'Super Admin'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal Kartu Stok (Read-Only Movement Ledger) */}
      <Modal
        isOpen={isMovementModalOpen}
        onClose={() => setIsMovementModalOpen(false)}
        title={`Kartu Stok: ${activeItemForMovement?.product?.name || ''}`}
        description={`Lokasi: ${activeItemForMovement?.store?.name || ''} | Saldo Saat Ini: ${activeItemForMovement?.quantity} ${getUnit(activeItemForMovement?.product)}`}
      >
        <div className="space-y-4">
          {loadingMovements ? (
            <div className="p-8 text-center text-xs text-slate-400">Memuat riwayat pergerakan stok...</div>
          ) : movements.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada catatan pergerakan stok untuk item ini.
            </div>
          ) : (
            <div className="border border-slate-800 rounded-xl bg-[#090D16] overflow-hidden">
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-800">
                {movements
                  .slice((movementsPage - 1) * movementsPageSize, movementsPage * movementsPageSize)
                  .map((mov) => (
                  <div key={mov.id} className="p-3 text-xs flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {getMovementBadge(mov.movement_type)}
                        <span className="text-[10px] text-slate-500">
                          {formatDateTimeJakarta(mov.created_at)}
                        </span>
                      </div>
                      <p className="text-slate-300 text-xs">{mov.notes || '-'}</p>
                      {mov.reference_id && (
                        <span className="text-[10px] text-slate-500 font-mono">Ref: {mov.reference_id}</span>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-bold text-sm flex items-center justify-end gap-1 ${
                          mov.quantity_delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {mov.quantity_delta > 0 ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {mov.quantity_delta > 0 ? `+${mov.quantity_delta}` : mov.quantity_delta}{' '}
                          {getUnit(activeItemForMovement?.product)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Saldo Akhir: <span className="text-white font-semibold">{mov.balance_after}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <Pagination
                currentPage={movementsPage}
                totalItems={movements.length}
                pageSize={movementsPageSize}
                onPageChange={setMovementsPage}
                itemLabel="mutasi stok"
              />
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button variant="secondary" onClick={() => setIsMovementModalOpen(false)}>
              Tutup
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Tolak Adjustment */}
      <Modal
        isOpen={isRejectModalOpen}
        onClose={() => setIsRejectModalOpen(false)}
        title={`Tolak Penyesuaian: ${selectedReqToReject?.request_number || ''}`}
        description="Saldo stok tidak akan berubah jika pengajuan ditolak."
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          <Input
            label="Alasan Penolakan"
            placeholder="Misal: Hitung ulang fisik terlebih dahulu"
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsRejectModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="bg-rose-600 hover:bg-rose-500 text-white"
              isLoading={actionLoadingId === selectedReqToReject?.id}
            >
              Tolak Pengajuan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function SuperAdminInventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-400">Memuat halaman cek stok & restok...</div>
      }
    >
      <SuperAdminInventoryContent />
    </Suspense>
  );
}
