import { NextRequest, NextResponse } from 'next/server';
import { submitNeedBackup } from '@/backend/record_conversation/worksheetService';
import { getCompanyScope } from '@/lib/services/access-scope';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * POST /api/record-conversation/backup
 * Creates a Need Backup ticket in a2_record_conversations (Neon).
 */
export async function POST(request: NextRequest) {
  const scope = await getCompanyScope();
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const jobNumber = typeof body.jobNumber === 'string' ? body.jobNumber.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!body.taskId || !jobNumber || !description) {
      return NextResponse.json(
        { success: false, error: 'taskId, jobNumber, and description are required.' },
        { status: 400 }
      );
    }

    const db = createAdminSupabaseClient();
    if (!db) {
      return NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 });
    }

    const { data: job } = await db
      .from('corp_jobs')
      .select('customer_id')
      .eq('job_number', jobNumber)
      .maybeSingle();
    const customerId = job?.customer_id || body.customerId || null;
    if (!customerId) {
      return NextResponse.json({ success: false, error: 'Customer for this task was not found.' }, { status: 404 });
    }
    if (!scope.isManager && !scope.companyIds.includes(customerId)) {
      return NextResponse.json({ success: false, error: 'This task is outside your company scope.' }, { status: 403 });
    }

    const result = await submitNeedBackup({
      taskId: String(body.taskId),
      jobNumber,
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      customerId,
      category: typeof body.category === 'string' ? body.category : 'Ticket',
      priority: body.priority === 'High / Urgent' ? 'High / Urgent' : 'Normal',
      description,
      requestedBy: typeof body.requestedBy === 'string' ? body.requestedBy : '',
    });

    if (result.error) {
      const message = result.error instanceof Error ? result.error.message : 'Failed to submit need backup.';
      return NextResponse.json({ success: false, error: message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: result.data }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
