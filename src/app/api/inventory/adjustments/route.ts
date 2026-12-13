import { NextResponse } from 'next/server';
import { repository } from '@/lib/db/repository';
import { getSessionUser } from '@/lib/auth/guards';
import { StockAdjustmentRequestStatus } from '@/types/domain';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || undefined;
    const status = (searchParams.get('status') as StockAdjustmentRequestStatus | null) || undefined;

    const list = await repository.getStockAdjustmentRequests({ storeId, status });
    return NextResponse.json({ success: true, data: list });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal memuat pengajuan penyesuaian stok.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { store_id, product_id, physical_quantity, notes, user_id } = body;

    if (!store_id || !product_id || physical_quantity === undefined || !notes?.trim()) {
      return NextResponse.json(
        {
          success: false,
          error: 'Field store_id, product_id, physical_quantity, dan alasan notes wajib diisi.',
        },
        { status: 400 }
      );
    }

    const qtyNum = Number(physical_quantity);
    if (isNaN(qtyNum) || qtyNum < 0) {
      return NextResponse.json(
        { success: false, error: 'Kuantitas fisik harus berupa angka valid >= 0.' },
        { status: 400 }
      );
    }

    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        { success: false, error: 'Sesi login tidak valid. Silakan login ulang.' },
        { status: 401 }
      );
    }
    const requestedBy = sessionUser.email || user_id || 'Manajer Logistik Kendal';

    const created = await repository.createStockAdjustmentRequest({
      store_id,
      product_id,
      physical_quantity: qtyNum,
      notes: notes.trim(),
      requested_by: requestedBy,
    });

    return NextResponse.json(
      {
        success: true,
        requires_approval: true,
        message: 'Pengajuan penyesuaian stok berhasil dikirim dan menunggu persetujuan Super Admin.',
        data: created,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal mengajukan penyesuaian stok.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
