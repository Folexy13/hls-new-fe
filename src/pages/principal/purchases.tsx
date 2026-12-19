import React, { useCallback, useEffect, useState } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Search, Plus, RefreshCcw, ChevronDown } from 'lucide-react';
import { toast } from 'react-toastify';
import BackToDashboardButton from '@/components/BackToDashboardButton';
import { apiClient } from '@/config/axios';
import { PrincipalPurchaseItem, voucherMoney, voucherService } from '@/services/voucherService';
import type { PaginationMeta } from '@/services/growthService';
import { getApiErrorMessage } from '@/utils/apiError';

interface InventoryProduct {
  id: number;
  name: string;
  price: number;
  stock: number;
  category?: string;
}

const defaultMeta: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 10,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

const PurchasesPage: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [purchases, setPurchases] = useState<PrincipalPurchaseItem[]>([]);
  const [summary, setSummary] = useState({ totalPurchases: 0, totalRevenueKobo: 0 });
  const [pagination, setPagination] = useState<PaginationMeta>(defaultMeta);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [openPurchaseId, setOpenPurchaseId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');

  // Record purchase modal state
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordForm, setRecordForm] = useState({
    supplementId: '',
    quantity: '1',
    benfekEmail: '',
    paymentMethod: 'cash' as 'cash' | 'bank_transfer' | 'pos',
    notes: '',
  });

  const loadPurchases = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const res = await voucherService.principalPurchases({
        page: currentPage,
        limit: 10,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        q: searchTerm.trim() || undefined,
      });
      setPurchases(res.items);
      setSummary(res.summary);
      setPagination(res.pagination);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to load purchases.');
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, searchTerm, statusFilter]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

  const openRecordModal = async () => {
    setIsRecordOpen(true);
    try {
      const res = await apiClient.get('/api/v2/supplements/user');
      const items = (res.data?.data?.supplements || []) as InventoryProduct[];
      setProducts(items.filter((item) => item.stock > 0));
    } catch {
      toast.error('Could not load your inventory products.');
    }
  };

  const handleRecordPurchase = async (event: React.FormEvent) => {
    event.preventDefault();
    const supplementId = Number.parseInt(recordForm.supplementId, 10);
    const quantity = Number.parseInt(recordForm.quantity, 10);
    if (!supplementId || !quantity || quantity < 1) {
      toast.error('Select a product and valid quantity.');
      return;
    }
    setRecording(true);
    try {
      await voucherService.recordPrincipalPurchase({
        supplementId,
        quantity,
        benfekEmail: recordForm.benfekEmail.trim() || undefined,
        paymentMethod: recordForm.paymentMethod,
        notes: recordForm.notes.trim() || undefined,
      });
      toast.success('Purchase recorded successfully.');
      setIsRecordOpen(false);
      setRecordForm({ supplementId: '', quantity: '1', benfekEmail: '', paymentMethod: 'cash', notes: '' });
      setCurrentPage(1);
      await loadPurchases();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not record purchase.'));
    } finally {
      setRecording(false);
    }
  };

  const getStatusColor = (status: string) => {
    const lower = status.toLowerCase();
    if (lower === 'completed' || lower === 'paid') return 'bg-green-100 text-green-800';
    if (lower.includes('pending')) return 'bg-yellow-100 text-yellow-800';
    if (lower === 'refunded' || lower === 'failed' || lower === 'cancelled') return 'bg-red-100 text-red-800';
    return 'bg-gray-100 text-gray-800';
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-16 pt-[70px]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-6">
        <BackToDashboardButton className="text-black/90 hover:text-black/80" />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Purchases</h1>
            <p className="text-sm text-gray-600 mt-1">
              {summary.totalPurchases} recorded purchases · Completed revenue: {voucherMoney(summary.totalRevenueKobo)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void loadPurchases()} disabled={isLoading}>
              <RefreshCcw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
            <Button onClick={() => void openRecordModal()} className="bg-emerald-700 hover:bg-emerald-800 text-white">
              <Plus className="h-4 w-4 mr-2" />
              Record Purchase
            </Button>
          </div>
        </div>

        <Card className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search order code, Benfek, or medication..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter purchases by status"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
              className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700"
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="pending payment">Pending payment</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </Card>

        {loadError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {loadError}
          </div>
        )}

        <Card className="overflow-hidden">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : purchases.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-gray-700 font-medium">No genuine purchases recorded yet.</p>
              <p className="text-sm text-gray-500 mt-1">
                Completed orders, medication voucher redemptions, and recorded in-pharmacy sales appear here.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Reference</TableHead>
                      <TableHead>Benfek</TableHead>
                      <TableHead>Products</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Payment</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {purchases.map((purchase) => (
                      <TableRow key={purchase.id}>
                        <TableCell className="font-mono text-xs font-medium">{purchase.orderNumber}</TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{purchase.benfekName}</div>
                          {purchase.benfekEmail && <div className="text-xs text-gray-500">{purchase.benfekEmail}</div>}
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-sm">
                          {purchase.productNames.join(', ')} ({purchase.items})
                        </TableCell>
                        <TableCell className="text-sm text-gray-600">
                          {new Date(purchase.date).toLocaleDateString('en-GB')}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-gray-900">{voucherMoney(purchase.amountKobo)}</div>
                          {purchase.voucherAmountKobo > 0 && (
                            <div className="text-xs text-emerald-700">
                              Voucher: {voucherMoney(purchase.voucherAmountKobo)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm capitalize">{purchase.paymentMethod}</TableCell>
                        <TableCell>
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(purchase.status)}`}>
                            {purchase.status}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden divide-y">
                {purchases.map((purchase) => {
                  const expanded = openPurchaseId === purchase.id;
                  return (
                    <div key={purchase.id} className="p-4">
                      <button
                        type="button"
                        onClick={() => setOpenPurchaseId(expanded ? null : purchase.id)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-gray-500">{purchase.orderNumber}</p>
                          <p className="font-semibold text-gray-900 truncate">{purchase.benfekName}</p>
                          <p className="text-sm font-medium text-emerald-800">{voucherMoney(purchase.amountKobo)}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(purchase.status)}`}>
                            {purchase.status}
                          </span>
                          <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                        </div>
                      </button>
                      {expanded && (
                        <div className="mt-3 pt-3 border-t text-xs text-gray-600 space-y-1">
                          <p><strong>Products:</strong> {purchase.productNames.join(', ')} ({purchase.items})</p>
                          <p><strong>Payment:</strong> {purchase.paymentMethod}</p>
                          {purchase.voucherAmountKobo > 0 && (
                            <p><strong>Voucher applied:</strong> {voucherMoney(purchase.voucherAmountKobo)}</p>
                          )}
                          <p><strong>Date:</strong> {new Date(purchase.date).toLocaleString('en-GB')}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {pagination.totalPages > 1 && (
                <div className="p-4 border-t flex flex-col sm:flex-row items-center justify-between gap-3">
                  <span className="text-xs text-gray-500">
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} purchases)
                  </span>
                  <Pagination className="sm:mx-0 sm:w-auto">
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          href="#"
                          onClick={(e) => { e.preventDefault(); setCurrentPage((p) => Math.max(1, p - 1)); }}
                          className={!pagination.hasPrevPage ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                        />
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationLink href="#" isActive onClick={(e) => e.preventDefault()}>
                          {pagination.page}
                        </PaginationLink>
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationNext
                          href="#"
                          onClick={(e) => { e.preventDefault(); setCurrentPage((p) => Math.min(pagination.totalPages, p + 1)); }}
                          className={!pagination.hasNextPage ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      <Dialog open={isRecordOpen} onOpenChange={setIsRecordOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record In-Pharmacy Purchase</DialogTitle>
            <DialogDescription>
              Log a genuine counter medication sale against your inventory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPurchase} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Product</label>
              <select
                required
                value={recordForm.supplementId}
                onChange={(e) => setRecordForm({ ...recordForm, supplementId: e.target.value })}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="">Select inventory product</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} — ₦{product.price.toLocaleString()} ({product.stock} in stock)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Quantity</label>
                <Input
                  type="number"
                  min={1}
                  required
                  value={recordForm.quantity}
                  onChange={(e) => setRecordForm({ ...recordForm, quantity: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Payment method</label>
                <select
                  value={recordForm.paymentMethod}
                  onChange={(e) => setRecordForm({ ...recordForm, paymentMethod: e.target.value as 'cash' | 'bank_transfer' | 'pos' })}
                  className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="pos">POS</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Benfek email (optional)</label>
              <Input
                type="email"
                placeholder="Link to an existing Benfek account"
                value={recordForm.benfekEmail}
                onChange={(e) => setRecordForm({ ...recordForm, benfekEmail: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Notes (optional)</label>
              <Input
                placeholder="Receipt number or counter note"
                value={recordForm.notes}
                onChange={(e) => setRecordForm({ ...recordForm, notes: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsRecordOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={recording} className="bg-emerald-700 hover:bg-emerald-800 text-white">
                {recording ? 'Recording...' : 'Record Purchase'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PurchasesPage;
