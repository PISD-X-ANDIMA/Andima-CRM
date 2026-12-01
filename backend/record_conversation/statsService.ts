import { prisma } from '@/lib/prisma';
import { supabase } from './supabaseClient';
import { DashboardStats } from './types';

/**
 * Mengambil ringkasan statistik untuk kartu metrik atas pada Record Conversation page:
 * 1. Total Pelanggan yang Dikelola (dari a1_company_list)
 * 2. Rapat Mendatang (dari a2_record_conversations berjenis Meeting)
 * 3. Kendala Lapangan Aktif (dari a3_tasks)
 */
export async function getDashboardStats(visibleCompanyIds?: string[] | null): Promise<DashboardStats> {
  if (Array.isArray(visibleCompanyIds) && visibleCompanyIds.length === 0) {
    return {
      totalManagedCustomers: 0,
      managedCustomersGrowth: '0',
      upcomingMeetingsCount: 0,
      upcomingMeetingNote: 'Tidak ada data',
      activeFieldIssuesCount: 0,
      activeFieldIssuesNote: 'Tidak ada data',
    };
  }
  try {
    const [totalCustomers, meetingCount, issueRes] = await Promise.all([
      prisma.a1_customers.count({
        where: {
          deleted_at: null,
          ...(Array.isArray(visibleCompanyIds) ? { id: { in: visibleCompanyIds } } : {}),
        },
      }),
      prisma.a1_meetings.count({
        where: {
          is_active: true,
          deleted_at: null,
          ...(Array.isArray(visibleCompanyIds) ? { customer_id: { in: visibleCompanyIds } } : {}),
        },
      }),
      supabase.from('a3_tasks').select('id', { count: 'exact', head: true }),
    ]);

    const issueCount = issueRes.count ?? 0;

    return {
      totalManagedCustomers: totalCustomers,
      managedCustomersGrowth: '+0',
      upcomingMeetingsCount: meetingCount,
      upcomingMeetingNote: meetingCount > 0 ? `${meetingCount} percakapan meeting tercatat` : 'Belum ada meeting',
      activeFieldIssuesCount: issueCount,
      activeFieldIssuesNote: issueCount > 0 ? `${issueCount} kendala memerlukan penanganan` : 'Tidak ada kendala aktif',
    };
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    return {
      totalManagedCustomers: 0,
      managedCustomersGrowth: '0',
      upcomingMeetingsCount: 0,
      upcomingMeetingNote: 'Tidak ada data',
      activeFieldIssuesCount: 0,
      activeFieldIssuesNote: 'Tidak ada data',
    };
  }
}
