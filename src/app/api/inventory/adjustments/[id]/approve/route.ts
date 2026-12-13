import { NextResponse } from 'next/server';
import { repository } from '@/lib/db/repository';
import { authenticateAndRequireRole, AuthorizationError } from '@/lib/auth/guards';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await authenticateAndRequireRole(['SUPER_ADMIN']);
    const body = await request.json().catch(() => ({}));
    const approvedBy = body.approved_by || user.email || 'Super Admin Kendal (Owner)';

    const updated = await repository.approveStockAdjustmentRequest(params.id, approvedBy);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 403 });
    }
    const message = error instanceof Error ? error.message : 'Gagal menyetujui penyesuaian stok.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
