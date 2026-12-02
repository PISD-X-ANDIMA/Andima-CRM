import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_SALES_CHECKLIST_LABELS,
  getFieldAgentTasks,
  getSalesChecklistsMap,
  normalizeSalesChecklist,
  saveFieldTaskNote,
  saveSalesChecklist,
} from '@/backend/record_conversation/worksheetService';
import { validateFieldNoteText } from '@/backend/record_conversation/noteLimits';
import { getCompanyScope } from '@/lib/services/access-scope';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { getA3WriteClient, getFieldAgentIdsForSales } from '@/lib/a3';
import { getCurrentUserScope } from '@/lib/auth/roles';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * GET /api/record-conversation/tasks
 * Field agent tasks visible to the signed-in user. A sales executive only sees
 * companies whose sales_id matches their account.
 */
export async function GET() {
  const scope = await getCompanyScope();
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }

  try {
    const serverSupabase = await createServerSupabaseClient();
    const dbClient =
      createAdminSupabaseClient() ||
      (() => {
        try {
          return getA3WriteClient();
        } catch {
          return null;
        }
      })() ||
      serverSupabase ||
      undefined;
    // Managers see every task; a sales executive only sees their own companies.
    let tasks = await getFieldAgentTasks(scope.isManager ? null : scope.companyIds, dbClient);
    if (!scope.isManager) {
      // Sales juga dibatasi ke task milik field agent di bawahnya (a3_field_agent_sales).
      const userSupabase = await createServerSupabaseClient();
      const userScope = userSupabase ? await getCurrentUserScope(userSupabase) : null;
      if (userScope?.role === 'sales_executive') {
        const { ids, available } = await getFieldAgentIdsForSales(dbClient, userScope.user.id);
        if (available) {
          const allowedAgentIds = new Set(ids);
          // Task tanpa agen tetap tampil agar sales masih bisa menugaskan.
          tasks = (tasks ?? []).filter(
            (task: any) => !task.field_agent_id || allowedAgentIds.has(task.field_agent_id)
          );
        }
      }
    }
    const response = NextResponse.json({ success: true, data: tasks ?? [] });
    response.headers.set('Cache-Control', 'private, no-cache, must-revalidate');
    return response;
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to load field agent tasks.' }, { status: 500 });
  }
}

/**
 * PATCH /api/record-conversation/tasks
 * Sales review: approve (Completed), request completion (Review), or archive.
 * Body: { taskId, action: 'approve' | 'request' | 'archive', notes? }
 */
export async function PATCH(request: NextRequest) {
  const scope = await getCompanyScope();
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const taskId = typeof body.taskId === 'string' ? body.taskId.replace(/^tsk-/, '') : '';
    const action = body.action;
    if (!taskId || !['approve', 'request', 'archive', 'checklist'].includes(action)) {
      return NextResponse.json({ success: false, error: 'taskId and a valid action are required.' }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const db = (createAdminSupabaseClient() || supabase) as any;
    if (!db) {
      return NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 });
    }

    const task = await prisma.a3_tasks.findUnique({
      where: { id: taskId },
      select: { id: true, job_id: true, status: true, review_status: true, completed_at: true },
    });
    if (!task) {
      return NextResponse.json({ success: false, error: 'Task not found.' }, { status: 404 });
    }
    const normalizedStatus = String(task.status || '').trim().toLowerCase();
    const isAlreadyApproved =
      task.review_status === 'Completed' &&
      normalizedStatus !== 'has issue' &&
      normalizedStatus !== 'has_issue';
    if (action !== 'checklist') {
      if (normalizedStatus !== 'completed' && normalizedStatus !== 'has issue' && normalizedStatus !== 'has_issue') {
        return NextResponse.json({ success: false, error: 'Only submitted reports can be reviewed.' }, { status: 409 });
      }

      if (action === 'approve' && normalizedStatus === 'completed' && task.review_status === 'Completed') {
        return NextResponse.json({ success: false, error: 'This task is already completed and approved.' }, { status: 409 });
      }
    }

    if (!scope.isManager) {
      const { data: job } = await db
        .from('corp_jobs')
        .select('customer_id')
        .eq('id', task.job_id)
        .maybeSingle();
      if (!job?.customer_id || !scope.companyIds.includes(job.customer_id)) {
        return NextResponse.json({ success: false, error: 'This report is outside your company scope.' }, { status: 403 });
      }
    }

    if (action === 'checklist') {
      if (scope.isManager) {
        return NextResponse.json({ success: false, error: 'Managers have read-only access.' }, { status: 403 });
      }
      if (isAlreadyApproved || task.review_status === 'Archived') {
        return NextResponse.json(
          { success: false, error: 'Verification checklist cannot be edited after the task is approved.' },
          { status: 409 }
        );
      }
      if (!Array.isArray(body.checklists)) {
        return NextResponse.json({ success: false, error: 'checklists array is required.' }, { status: 400 });
      }
      const saved = await saveSalesChecklist({
        taskId,
        checklists: body.checklists,
        updatedBy: scope.userId || null,
      });
      if (!saved.success) {
        return NextResponse.json(
          { success: false, error: saved.error || 'Failed to save verification checklist.' },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        data: {
          taskId,
          checklists: saved.data,
        },
      });
    }

    if (action === 'approve') {
      const checklistMap = await getSalesChecklistsMap([taskId]);
      const checklistItems = checklistMap.get(taskId) || normalizeSalesChecklist([]);
      const allVerified =
        checklistItems.length === DEFAULT_SALES_CHECKLIST_LABELS.length &&
        checklistItems.every((item) => item.is_verified);
      if (!allVerified) {
        return NextResponse.json(
          { success: false, error: 'All 5 verification checklist items must be verified before approving.' },
          { status: 400 }
        );
      }
    }

    const hasCustomNotes = typeof body.notes === 'string' && body.notes.trim().length > 0;
    if (hasCustomNotes) {
      const noteError = validateFieldNoteText(body.notes);
      if (noteError) {
        return NextResponse.json({ success: false, error: noteError }, { status: 400 });
      }
    }

    const reviewStatus = action === 'approve' ? 'Completed' : action === 'archive' ? 'Archived' : 'Review';
    const updatePayload: {
      review_status: string;
      updated_at: Date;
      status?: string;
      completed_at?: Date;
    } = {
      review_status: reviewStatus,
      updated_at: new Date(),
    };
    if (action === 'approve') {
      updatePayload.status = 'Completed';
      if (!task.completed_at) {
        updatePayload.completed_at = new Date();
      }
    }

    const updatedRow = await prisma.a3_tasks.update({
      where: { id: taskId },
      data: updatePayload,
      select: { id: true, status: true, review_status: true },
    });
    if (!updatedRow) {
      return NextResponse.json({ success: false, error: 'Unable to update task status.' }, { status: 409 });
    }

    if (typeof body.notes === 'string' && body.notes.trim()) {
      await saveFieldTaskNote({ taskId, notes: body.notes, salesId: scope.userId || null });
    } else if (action === 'approve' && task.status === 'Has Issue') {
      const existingNotes = await prisma.a2_field_task_notes.findMany({
        where: { task_id: taskId },
        select: { notes: true },
      });
      const hasReply = (existingNotes || []).some(
        (n) => !(typeof n.notes === 'string' && n.notes.startsWith('Handover location:'))
      );
      if (!hasReply) {
        await saveFieldTaskNote({
          taskId,
          notes: 'Kendala telah ditinjau dan disetujui oleh Tim A2.',
          salesId: scope.userId || null,
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        taskId,
        status: updatedRow.status,
        review_status: updatedRow.review_status || reviewStatus,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/record-conversation/tasks
 * Saves a complementary note from a Sales Executive into a2_field_task_notes (Max 50 words).
 */
export async function POST(request: NextRequest) {
  const scope = await getCompanyScope();
  if (!scope) {
    return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { taskId, notes } = body;

    if (!taskId || typeof notes !== 'string') {
      return NextResponse.json(
        { success: false, error: 'taskId and notes are required.' },
        { status: 400 }
      );
    }

    const serverSupabase = await createServerSupabaseClient();
    const writeClient =
      createAdminSupabaseClient() ||
      (() => {
        try {
          return getA3WriteClient();
        } catch {
          return null;
        }
      })() ||
      serverSupabase;

    if (!writeClient) {
      return NextResponse.json({ success: false, error: 'Database client unavailable' }, { status: 503 });
    }

    if (!scope.isManager) {
      const cleanId = String(taskId).replace(/^tsk-/, '');
      const task = await prisma.a3_tasks.findUnique({
        where: { id: cleanId },
        select: { id: true, job_id: true },
      });
      if (!task) {
        return NextResponse.json({ success: false, error: 'Task not found.' }, { status: 404 });
      }
      const { data: job } = await writeClient
        .from('corp_jobs')
        .select('customer_id')
        .eq('id', task.job_id)
        .maybeSingle();
      if (!job?.customer_id || !scope.companyIds.includes(job.customer_id)) {
        return NextResponse.json({ success: false, error: 'This report is outside your company scope.' }, { status: 403 });
      }
    }

    const result = await saveFieldTaskNote({
      taskId,
      notes,
      salesId: scope.userId || null,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || 'Failed to save note.' },
        { status: 400 }
      );
    }

    // Tandai issue di a3_tasks sudah ditangani A2 agar status berubah menjadi Completed & masuk ke Field Reports A3
    const cleanTaskId = String(taskId).replace(/^tsk-/, '');
    if (cleanTaskId) {
      const existingTask = await prisma.a3_tasks.findUnique({
        where: { id: cleanTaskId },
        select: { id: true, status: true, issue_description: true, completed_at: true },
      });
      const normalizedTaskStatus = String(existingTask?.status || '').trim().toLowerCase();
      if (
        existingTask &&
        (normalizedTaskStatus === 'has issue' ||
          normalizedTaskStatus === 'has_issue' ||
          Boolean(existingTask.issue_description))
      ) {
        await prisma.a3_tasks.update({
          where: { id: cleanTaskId },
          data: {
            status: 'Completed',
            review_status: 'Completed',
            completed_at: existingTask.completed_at || new Date(),
            updated_at: new Date(),
          },
        });
      }
    }

    return NextResponse.json(
      { success: true, data: result.data },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
