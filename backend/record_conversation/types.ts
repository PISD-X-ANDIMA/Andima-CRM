export interface CompanyItem {
  company_list_id: string;
  job_number: string;
  name: string;
  company_name: string;
  created_by: string;
  customer_code: string | null;
}

export interface EmployeeItem {
  id: string;
  employee_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  work_location?: string | null;
  avatar_url?: string | null;
}

export interface RecordConversationItem {
  id: string;
  job_number: string | null;
  customer_id: string;
  meeting_id?: string | null;
  customer_code: string | null;
  sales_pic_id: string;
  channel_type: string;
  conversation_date: string;
  summary: string;
  need_assistance: boolean;
  /** a2_conversation_alerts.status: Pending, In Progress, or Reviewed. Null when no alert row exists. */
  alert_status?: 'Pending' | 'In Progress' | 'Reviewed' | null;
  manager_notes?: string | null;
  manager_name?: string | null;
  manager_role?: string | null;
  responded_at?: string | null;
  urgency_level: 'high_priority' | 'average' | 'critical' | 'standard' | null;
  synced_to_ctrack: boolean;
  document_urls?: string[] | null;
  status: 'active' | 'archived';
  created_by: string;
  created_at?: string;
  updated_at?: string;
  // Joined relation fields for UI
  company_name?: string;
  client_contact_name?: string;
  sales_pic_name?: string;
  sales_pic_role?: string;
}

export interface ConversationFileItem {
  id: string;
  conversation_id: string;
  file_name: string;
  file_type: string;
  file_url: string;
  file_size_kb: number | null;
  uploaded_by: string;
  uploaded_at?: string;
}

export interface WorksheetPhysicalItem {
  id: string;
  worksheet_id: number;
  item_label: string;
  item_value: string;
  item_unit: string | null;
  sort_order: number;
  created_at?: string;
}

export interface WorksheetPhotoItem {
  id: string;
  worksheet_id: number;
  photo_label: string;
  photo_status: string;
  photo_url: string | null;
  file_name: string | null;
  taken_at: string | null;
  is_verified: boolean;
  sort_order: number;
  created_at?: string;
}

export interface WorksheetDocumentItem {
  id: string;
  worksheet_id: number;
  doc_name: string;
  doc_type: string;
  file_size_kb: number | null;
  doc_url: string;
  doc_description: string | null;
  is_verified: boolean;
  uploaded_by?: string | null;
  uploaded_at?: string;
  created_at?: string;
}

export interface WorksheetChecklistItem {
  id: string;
  worksheet_id: number;
  check_label: string;
  is_verified: boolean;
  verified_by?: string | null;
  verified_at?: string | null;
  sort_order: number;
  created_at?: string;
}

export interface WorksheetItem {
  worksheet_id: number;
  transaction_no: string;
  job_no: string;
  customer_id: string;
  created_by_user_id?: number | null;
  create_date: string;
  status_kendala: 'normal' | 'kendala_terdeteksi' | string;
  field_agent_id?: string | null;
  sales_pic_id?: string | null;
  shipper?: string | null;
  consignee?: string | null;
  mawb?: string | null;
  hawb?: string | null;
  handover_datetime?: string | null;
  handover_location?: string | null;
  pihak_penyerah?: string | null;
  pihak_penerima?: string | null;
  is_dangerous_goods: boolean;
  special_handling?: string | null;
  has_issue: boolean;
  issue_note?: string | null;
  is_exported_pdf: boolean;
  updated_at?: string;
  conversation_id?: string | null;
  // Joined / UI helper fields
  company_name?: string;
  field_agent_name?: string;
  field_agent_role?: string;
  field_agent_initials?: string;
  sales_pic_name?: string;
  // Child details
  physical_items?: WorksheetPhysicalItem[];
  photos?: WorksheetPhotoItem[];
  documents?: WorksheetDocumentItem[];
  checklists?: WorksheetChecklistItem[];
}

export interface NewConversationPayload {
  customer_id: string;
  meeting_id?: string | null;
  customer_code?: string;
  channel_type: string;
  conversation_date?: string;
  summary: string;
  need_assistance: boolean;
  urgency_level: 'high_priority' | 'average' | 'critical' | 'standard';
  synced_to_ctrack?: boolean;
  job_number?: string;
  sales_pic_name?: string;
  uploaded_file?: {
    file_name: string;
    file_type: string;
    file_url: string;
    file_size_kb: number;
  } | null;
  uploaded_files?: {
    file_name: string;
    file_type: string;
    file_url: string;
    file_size_kb: number;
  }[];
}

export interface UpdateConversationPayload {
  id: string;
  summary?: string;
  channel_type?: string;
  urgency_level?: 'high_priority' | 'average' | 'standard' | 'critical' | null;
  need_assistance?: boolean;
  status?: 'active' | 'archived';
  job_number?: string | null;
  document_urls?: string[];
}

export interface DashboardStats {
  totalManagedCustomers: number;
  managedCustomersGrowth: string;
  upcomingMeetingsCount: number;
  upcomingMeetingNote: string;
  activeFieldIssuesCount: number;
  activeFieldIssuesNote: string;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type TaskStatus = 'Assigned' | 'Unassigned' | 'In Progress' | 'Completed';

export interface TimelineEvent {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  author: string;
  status: 'completed' | 'current' | 'pending' | 'alert';
}

export interface FieldTaskItem {
  id: string;
  task_id_code?: string;
  job_number: string;
  customer_id?: string;
  customer_name: string;
  customer_code?: string;
  shipper?: string;
  consignee?: string;
  mawb?: string;
  hawb?: string;
  handover_datetime: string;
  handover_location: string;
  field_agent_name?: string;
  status: TaskStatus;
  has_issue: boolean;
  issue_type?: string;
  issue_category?: string;
  issue_note?: string;
  issue_photos?: string[];
  issue_files?: {
    name: string;
    size: string;
    type: string;
    badge: string;
    url: string;
  }[];
  issue_document_status?: string;
  variance_tolerance?: string;
  issue_reported_at?: string;
  photo_count: number;
  doc_count: number;
  result_photos?: string[];
  result_docs?: { name: string; size: string; url: string }[];
  gross_weight?: string;
  cargo_pieces?: string;
  packaging_type?: string;
  special_handling?: string;
  checklists?: { label: string; is_verified: boolean }[];
  timeline: TimelineEvent[];
  notes?: string;
}

export interface NeedBackupTicketLog {
  id: string;
  author: string;
  role?: string;
  timestamp: string;
  message: string;
  is_active?: boolean;
}

export interface NeedBackupTicket {
  id: string;
  ticket_id: string;
  job_number: string;
  customer_name?: string;
  category: string;
  priority: 'High' | 'Medium' | 'Low';
  date: string;
  time?: string;
  status: 'Open' | 'Inprogress' | 'Resolved';
  connected_job?: string;
  sla_description?: string;
  description?: string;
  requested_by?: string;
  logs?: NeedBackupTicketLog[];
  created_at?: string;
}

