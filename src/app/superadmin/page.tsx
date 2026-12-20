import React from 'react';
import { db } from '@/lib/db/repository';
import SuperAdminDashboardClient, {
  SuperAdminDashboardInitialData,
} from './SuperAdminDashboardClient';

export const dynamic = 'force-dynamic';

function getCurrentWibDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function getMonthBounds(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    startDate: `${y}-${pad(m)}-01`,
    endDate: `${y}-${pad(m)}-${pad(lastDay)}`,
  };
}

export default async function SuperAdminDashboardPage() {
  const today = getCurrentWibDate();
  const month = today.slice(0, 7);
  const { startDate, endDate } = getMonthBounds(month);

  const [
    stores,
    products,
    users,
    report,
    storeSummaries,
    deposits,
    centralExp,
    transfers,
    purchases,
  ] = await Promise.all([
    db.getStores(),
    db.getProducts(),
    db.getUserProfiles(),
    db.getFinancialReport({ startDate, endDate }),
    db.getStoreTransactionSummaries({ startDate, endDate }),
    db.getCashDeposits(),
    db.getCentralExpensesSummary({ startDate, endDate }),
    db.getStockTransfers(),
    db.getPurchases(),
  ]);

  const initialData: SuperAdminDashboardInitialData = {
    month,
    today,
    stores,
    products,
    users,
    report,
    storeSummaries,
    deposits,
    centralExpensesTotal: Number(centralExp?.total) || 0,
    centralExpensesCount: Number(centralExp?.count) || 0,
    pendingTransfersCount: transfers.filter(
      (t) => t.status === 'PENDING_APPROVAL' || t.status === 'RETURN_REQUESTED'
    ).length,
    pendingPurchasesCount: purchases.filter((p) => p.status === 'PENDING_APPROVAL').length,
  };

  return <SuperAdminDashboardClient initialData={initialData} />;
}
