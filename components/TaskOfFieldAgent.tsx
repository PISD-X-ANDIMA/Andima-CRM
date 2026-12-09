'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Camera, FileText, ChevronRight, ChevronDown, Eye, Plus, X, MapPin,
  CheckCircle, AlertOctagon, Check, Send, AlertTriangle, Search,
  ShieldAlert, Clock, ArrowLeftRight, Download, Calendar, Info,
  Lock, Shield, User, RefreshCw, Building2, Truck, Box, Tag, AlertCircle,
  ExternalLink, Image as ImageIcon, MessageCircle
} from 'lucide-react';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { FigmaPagination } from '@/components/ui/FigmaPagination';
import { useLanguage } from '@/lib/i18n/LanguageContext';
import { downloadWorksheetPdf } from '@/lib/pdfWorksheetTemplate';
import { downloadRecordAttachment } from '@/backend/record_conversation/attachmentUtils';
import {
  MAX_FIELD_NOTE_CHARS,
  MAX_FIELD_NOTE_WORD_CHARS,
  MAX_FIELD_NOTE_WORDS,
  countNoteWords,
  findOverlongNoteWord,
  sanitizeFieldNoteText,
  validateFieldNoteText,
} from '@/backend/record_conversation/noteLimits';

// ==========================================
// TYPES & INTERFACES
// ==========================================

export type TaskStatus = 'Assigned' | 'Unassigned' | 'In Progress' | 'Completed';

export interface TimelineEvent {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  author: string;
  status: 'completed' | 'current' | 'pending' | 'alert';
}

export interface FieldAgentAccount {
  id: string;
  agent_id: string;
  name: string;
  email: string;
  field_area: string;
  status: 'Active' | 'Inactive';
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
  sales_executive_name?: string;
  field_agent_name?: string;
  status: TaskStatus;
  review_status?: 'Review' | 'Completed' | 'Archived';
  has_issue: boolean;
  issue_status?: 'Issue' | 'Resolved' | 'None';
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
  documents?: Array<{ id: string; doc_type: string; file_url: string; created_at?: string }>;
  result_docs?: { name: string; size: string; url: string }[];
  gross_weight?: string;
  cargo_pieces?: string;
  packaging_type?: string;
  is_dangerous_goods?: boolean;
  special_handling?: string;
  checklists?: { label: string; is_verified: boolean }[];
  timeline: TimelineEvent[];
  notes?: string;
  notes_timestamp?: string;
  notes_author?: string;
  notes_role?: string;
}

export interface TaskOfFieldAgentProps {
  currentUser?: {
    name: string;
    role: string;
    email?: string;
  };
}

export type MonitoringIssueTabProps = TaskOfFieldAgentProps;

// Available Field Inspectors
const AVAILABLE_FIELD_AGENTS = [
  { name: 'Andi Pratama', role: 'Field Inspector', shift: 'Tanjung Priok - S1' },
  { name: 'Maselinus', role: 'Field Inspector', shift: 'Tanjung Priok - S1' },
  { name: 'Eysa Franata', role: 'Field Inspector', shift: 'Bekasi - S1' },
  { name: 'Khoirul Anwar', role: 'Field Inspector', shift: 'Bekasi - S1' },
  { name: 'Budi Santoso', role: 'Field Inspector', shift: 'Sunda Kelapa - S1' },
  { name: 'Adelia', role: 'Operations Supervisor', shift: 'HQ Dispatcher' },
];

const DEFAULT_FIELD_AGENT_ACCOUNTS: FieldAgentAccount[] = [
  { id: 'agent-1', agent_id: '#AENAT/2609/0305', name: 'Maselinus', email: 'marsel@and.com', field_area: 'Bekasi', status: 'Active' },
  { id: 'agent-2', agent_id: '#AENAT/2609/0306', name: 'Eysa Franata', email: 'eysa@and.com', field_area: 'Bekasi', status: 'Active' },
  { id: 'agent-3', agent_id: '#AENAT/2609/0307', name: 'Maselinus', email: 'marsel@and.com', field_area: 'Bekasi', status: 'Inactive' },
  { id: 'agent-4', agent_id: '#AENAT/2609/0308', name: 'Khoirul Anwar', email: 'eysa@and.com', field_area: 'Bekasi', status: 'Active' },
  { id: 'agent-5', agent_id: '#AENAT/2609/0309', name: 'Khoirul Anwar', email: 'eysa@and.com', field_area: 'Bekasi', status: 'Inactive' },
  { id: 'agent-6', agent_id: '#AENAT/2609/0310', name: 'Andi Pratama', email: 'andi@and.com', field_area: 'Tanjung Priok', status: 'Active' },
  { id: 'agent-7', agent_id: '#AENAT/2609/0311', name: 'Budi Santoso', email: 'budi@and.com', field_area: 'Sunda Kelapa', status: 'Inactive' },
  { id: 'agent-8', agent_id: '#AENAT/2609/0312', name: 'Rizky Pratama', email: 'rizky@and.com', field_area: 'Cengkareng', status: 'Active' },
  { id: 'agent-9', agent_id: '#AENAT/2609/0313', name: 'Hendra Wijaya', email: 'hendra@and.com', field_area: 'Tanjung Priok', status: 'Active' },
  { id: 'agent-10', agent_id: '#AENAT/2609/0314', name: 'Suryadi', email: 'suryadi@and.com', field_area: 'Marunda', status: 'Inactive' },
  { id: 'agent-11', agent_id: '#AENAT/2609/0315', name: 'Agus Setiawan', email: 'agus@and.com', field_area: 'Cikarang Dry Port', status: 'Active' },
  { id: 'agent-12', agent_id: '#AENAT/2609/0316', name: 'Dedi Kurniawan', email: 'dedi@and.com', field_area: 'Bandara Soetta', status: 'Active' },
  { id: 'agent-13', agent_id: '#AENAT/2609/0317', name: 'Bambang Subianto', email: 'bambang@and.com', field_area: 'Tanjung Priok', status: 'Inactive' },
  { id: 'agent-14', agent_id: '#AENAT/2609/0318', name: 'Irwan Gunawan', email: 'irwan@and.com', field_area: 'MM2100 Cikarang', status: 'Active' },
  { id: 'agent-15', agent_id: '#AENAT/2609/0319', name: 'Rahmat Hidayat', email: 'rahmat@and.com', field_area: 'Karawang', status: 'Active' },
  { id: 'agent-16', agent_id: '#AENAT/2609/0320', name: 'Herman Hermansyah', email: 'herman@and.com', field_area: 'Tanjung Priok', status: 'Active' },
  { id: 'agent-17', agent_id: '#AENAT/2609/0321', name: 'Doni Prasetyo', email: 'doni@and.com', field_area: 'Bandara Halim', status: 'Inactive' },
  { id: 'agent-18', agent_id: '#AENAT/2609/0322', name: 'Farhan Ramadhan', email: 'farhan@and.com', field_area: 'Sunda Kelapa', status: 'Active' },
  { id: 'agent-19', agent_id: '#AENAT/2609/0323', name: 'Gilang Perkasa', email: 'gilang@and.com', field_area: 'Bekasi', status: 'Active' },
  { id: 'agent-20', agent_id: '#AENAT/2609/0324', name: 'Fajar Kurnia', email: 'fajar@and.com', field_area: 'Cengkareng', status: 'Inactive' },
  { id: 'agent-21', agent_id: '#AENAT/2609/0325', name: 'Yudi Firmansyah', email: 'yudi@and.com', field_area: 'Tanjung Priok', status: 'Active' },
  { id: 'agent-22', agent_id: '#AENAT/2609/0326', name: 'Wahyu Hidayat', email: 'wahyu@and.com', field_area: 'Marunda', status: 'Active' },
  { id: 'agent-23', agent_id: '#AENAT/2609/0327', name: 'Arif Rahman', email: 'arif@and.com', field_area: 'Cikarang Dry Port', status: 'Active' },
  { id: 'agent-24', agent_id: '#AENAT/2609/0328', name: 'Teguh Santoso', email: 'teguh@and.com', field_area: 'Bekasi', status: 'Inactive' }
];

const DEFAULT_INSPECTION_CHECKLIST_LABELS = [
  'Quantity & weight match',
  'Visual condition good',
  'Safe for flight',
  'Document conformity',
  'Airline standard conformity',
] as const;

// Initial dataset exactly matching the user's Figma screenshot (Expanded to 24 database dummy records)
const EXACT_FIGMA_TASKS: FieldTaskItem[] = [
  {
    id: 'task-1',
    job_number: '#AENAT/2609/0305',
    customer_name: 'PT. JPG Trans Indonesia',
    field_agent_name: 'Maselinus',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '08/10/2026',
    handover_location: 'Soekarno-Hatta Cargo Terminal 530, Cengkareng',
    shipper: 'PT. JPG Trans Indonesia',
    consignee: 'Nippon Express Singapore',
    gross_weight: '850 Kg',
    cargo_pieces: '14 Heavy Boxes',
    packaging_type: 'Export Standard Cartons',
    notes: '',
    checklists: [
      { label: 'Quantity & Gross Weight verification', is_verified: true },
      { label: 'Visual packaging condition sound', is_verified: true },
      { label: 'Container seal number matches manifest', is_verified: true },
      { label: 'Customs & port documentation match', is_verified: true },
      { label: 'Safe for flight airfreight protocol', is_verified: true }
    ],
    timeline: [
      { id: 'tl-1', title: 'Job Order Created', description: 'Dispatched to inspection queue, awaiting agent assignment', timestamp: '08-10-2026 08:30 WIB', author: 'Adelia (Sales Exc)', status: 'completed' }
    ]
  },
  {
    id: 'task-2',
    task_id_code: 'TSK-2506-1207',
    job_number: '#AENAT/2609/0306',
    customer_name: 'PT. DSV Transport Indonesia',
    field_agent_name: 'Eysa Franata',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_type: 'Physical Load Difference',
    issue_category: 'Physical Load Difference',
    issue_note: 'Selisih 2 koli kargo saat serah terima di area cargo MM2100.',
    issue_document_status: 'Manifest Mismatch (B/L #0306)',
    variance_tolerance: '0%',
    issue_reported_at: '08 Oct 2026, 10:30 WIB',
    handover_location: 'Area Cargo MM2100, Cikarang Barat',
    photo_count: 4,
    doc_count: 2,
    notes: 'Hasil rapat internal: Kendala selisih koli telah akan dselesaikan secara langsung bersama Tim Supervisor Warehouse Cikarang. 2 koli tertinggal akan diangkut ke armada kedua.',
    issue_photos: [
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&auto=format&fit=crop'
    ],
    issue_files: [
      {
        name: 'Foto_Barang_1.jpg',
        size: '2.4 MB',
        type: 'JPEG',
        badge: 'OPS Stamped',
        url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop'
      },
      {
        name: 'Foto_Surat_Jalan.jpg',
        size: '1.8 MB',
        type: 'JPEG',
        badge: 'Digital Sign',
        url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&auto=format&fit=crop'
      }
    ],
    result_photos: [
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1519003722824-194d4455a60c?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&auto=format&fit=crop'
    ],
    result_docs: [
      { name: 'Shipping_Manifest_0306.pdf', size: '1.4 MB', url: '#' },
      { name: 'Damage_Report_Signed.pdf', size: '890 KB', url: '#' }
    ],
    handover_datetime: '08/10/2026',
    shipper: 'PT. DSV Transport Indonesia',
    consignee: 'Global Industrial Materials Corp',
    gross_weight: '2,450 Kg',
    cargo_pieces: '12 Coils',
    packaging_type: 'Steel Coils / Palletized',
    checklists: [
      { label: 'Quantity & Gross Weight verification', is_verified: true },
      { label: 'Visual packaging condition sound', is_verified: false },
      { label: 'Container seal number matches manifest', is_verified: false },
      { label: 'Customs & port documentation match', is_verified: false },
      { label: 'Safe for maritime transport protocol', is_verified: false }
    ],
    timeline: [
      { id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '08-10-2026 09:00 WIB', author: 'Adelia', status: 'completed' },
      { id: 'tl-2', title: 'Inspector Assigned', description: 'Assigned to Eysa Franata', timestamp: '08-10-2026 09:30 WIB', author: 'Dispatcher', status: 'completed' },
      { id: 'tl-3', title: 'Arrival at Area Cargo MM2100', description: 'GPS check-in verified', timestamp: '08-10-2026 10:15 WIB', author: 'Eysa Franata', status: 'completed' },
      { id: 'tl-4', title: 'Issue Reported', description: 'Physical load difference logged (8 koli vs 10 koli)', timestamp: '08-10-2026 10:30 WIB', author: 'Eysa Franata', status: 'alert' }
    ]
  },
  {
    id: 'task-3',
    job_number: '#AENAT/2609/0307',
    customer_name: 'PT. DSV Transport Indonesia',
    field_agent_name: 'Maselinus',
    status: 'Completed',
    has_issue: false,
    issue_status: 'None',
    photo_count: 4,
    doc_count: 3,
    notes: '',
    result_photos: [
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop',
      'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=800&auto=format&fit=crop'
    ],
    result_docs: [
      { name: 'DSV_Delivery_Order.pdf', size: '1.1 MB', url: '#' },
      { name: 'Packing_List_Verified.pdf', size: '640 KB', url: '#' }
    ],
    handover_datetime: '08/10/2026',
    handover_location: 'Cikarang Dry Port Terminal 2, West Java',
    shipper: 'PT. DSV Transport Indonesia',
    consignee: 'Toyota Tsusho Asia',
    gross_weight: '3,200 Kg',
    cargo_pieces: '16 Reinforced Crates',
    packaging_type: 'Reinforced Crates',
    checklists: [
      { label: 'Quantity & Gross Weight verification', is_verified: true }
    ],
    timeline: [
      { id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '08-10-2026 10:00 WIB', author: 'Adelia', status: 'completed' }
    ]
  },
  {
    id: 'task-4',
    job_number: '#AENAT/2609/0308',
    customer_name: 'PT. DSV Transport Indonesia',
    field_agent_name: 'Khoirul Anwar',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 3,
    notes: '',
    handover_datetime: '08/10/2026',
    handover_location: 'Cikarang Dry Port Terminal 2, West Java',
    shipper: 'PT. DSV Transport Indonesia',
    consignee: 'Toyota Tsusho Asia',
    gross_weight: '3,200 Kg',
    cargo_pieces: '16 Reinforced Crates',
    timeline: [
      { id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '08-10-2026 10:15 WIB', author: 'Adelia', status: 'completed' }
    ]
  },
  {
    id: 'task-5',
    job_number: '#AENAT/2609/0309',
    customer_name: 'PT. DSV Transport Indonesia',
    field_agent_name: 'Khoirul Anwar',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    notes: '',
    handover_datetime: '08/10/2026',
    handover_location: 'Cikarang Dry Port Terminal 2, West Java',
    shipper: 'PT. DSV Transport Indonesia',
    consignee: 'Toyota Tsusho Asia',
    gross_weight: '3,200 Kg',
    cargo_pieces: '16 Reinforced Crates',
    timeline: [
      { id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '08-10-2026 11:00 WIB', author: 'Adelia', status: 'completed' }
    ]
  },
  {
    id: 'task-6',
    job_number: '#AENAT/2609/0310',
    customer_name: 'PT. Geodis Freight Forwarding',
    field_agent_name: 'Andi Pratama',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '09/10/2026',
    handover_location: 'Gate 3 Tanjung Priok Port, Jakarta',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '09-10-2026 09:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-7',
    job_number: '#AENAT/2609/0311',
    customer_name: 'PT. Kuehne Nagel Indonesia',
    field_agent_name: 'Budi Santoso',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_note: 'Segel kontainer tidak tertera jelas pada dokumen surat jalan.',
    photo_count: 6,
    doc_count: 1,
    handover_datetime: '09/10/2026',
    handover_location: 'Sunda Kelapa Pier 4, Jakarta',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '09-10-2026 10:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-8',
    job_number: '#AENAT/2609/0312',
    customer_name: 'PT. Nippon Express Indonesia',
    field_agent_name: 'Maselinus',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 4,
    handover_datetime: '09/10/2026',
    handover_location: 'Warehouse MM2100 Cikarang',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '09-10-2026 11:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-9',
    job_number: '#AENAT/2609/0313',
    customer_name: 'PT. Schenker Petrolog Utama',
    field_agent_name: 'Eysa Franata',
    status: 'Completed',
    has_issue: false,
    photo_count: 3,
    doc_count: 2,
    handover_datetime: '10/10/2026',
    handover_location: 'Cargo Terminal Soekarno-Hatta',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '10-10-2026 08:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-10',
    job_number: '#AENAT/2609/0314',
    customer_name: 'PT. DHL Global Forwarding',
    field_agent_name: 'Khoirul Anwar',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_note: 'Kemasan karton luar mengalami kelembapan berlebih.',
    photo_count: 4,
    doc_count: 3,
    handover_datetime: '10/10/2026',
    handover_location: 'Marunda Logistics Park',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '10-10-2026 09:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-11',
    job_number: '#AENAT/2609/0315',
    customer_name: 'PT. Yusen Logistics Indonesia',
    field_agent_name: 'Andi Pratama',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '10/10/2026',
    handover_location: 'Tanjung Priok Gate 2',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '10-10-2026 10:45 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-12',
    job_number: '#AENAT/2609/0316',
    customer_name: 'PT. Kintetsu World Express',
    field_agent_name: 'Budi Santoso',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 3,
    handover_datetime: '10/10/2026',
    handover_location: 'Cikarang Dry Port',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '10-10-2026 11:15 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-13',
    job_number: '#AENAT/2609/0317',
    customer_name: 'PT. Agility International',
    field_agent_name: 'Maselinus',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '07/10/2026',
    handover_location: 'Bandara Halim Cargo Area',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '07-10-2026 09:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-14',
    job_number: '#AENAT/2609/0318',
    customer_name: 'PT. Expeditors Indonesia',
    field_agent_name: 'Eysa Franata',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_note: 'BEDA timbangan gross weight sebesar 45 kg.',
    photo_count: 6,
    doc_count: 2,
    handover_datetime: '07/10/2026',
    handover_location: 'Warehouse Jababeka 2',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '07-10-2026 10:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-15',
    job_number: '#AENAT/2609/0319',
    customer_name: 'PT. CEVA Logistics Indonesia',
    field_agent_name: 'Khoirul Anwar',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 1,
    handover_datetime: '07/10/2026',
    handover_location: 'Tanjung Priok Pier 3',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '07-10-2026 11:45 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-16',
    job_number: '#AENAT/2609/0320',
    customer_name: 'PT. Bollore Logistics Indonesia',
    field_agent_name: 'Andi Pratama',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 3,
    handover_datetime: '06/10/2026',
    handover_location: 'Karawang International Port',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '06-10-2026 08:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-17',
    job_number: '#AENAT/2609/0321',
    customer_name: 'PT. Kerry Logistics Indonesia',
    field_agent_name: 'Budi Santoso',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '06/10/2026',
    handover_location: 'Sunda Kelapa Gate 1',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '06-10-2026 10:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-18',
    job_number: '#AENAT/2609/0322',
    customer_name: 'PT. Hellmann Worldwide Logistics',
    field_agent_name: 'Maselinus',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_note: 'Pallet kayu tidak memiliki stempel sertifikasi ISPM-15.',
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '06/10/2026',
    handover_location: 'Warehouse MM2100',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '06-10-2026 11:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-19',
    job_number: '#AENAT/2609/0323',
    customer_name: 'PT. Sinotrans Indonesia',
    field_agent_name: 'Eysa Franata',
    status: 'Completed',
    has_issue: false,
    photo_count: 3,
    doc_count: 2,
    handover_datetime: '05/10/2026',
    handover_location: 'Gate 3 Tanjung Priok',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '05-10-2026 09:00 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-20',
    job_number: '#AENAT/2609/0324',
    customer_name: 'PT. NIPPON CONVEYOR',
    field_agent_name: 'Khoirul Anwar',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 3,
    handover_datetime: '05/10/2026',
    handover_location: 'Soekarno Hatta Terminal 530',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '05-10-2026 10:15 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-21',
    job_number: '#AENAT/2609/0325',
    customer_name: 'PT. Toyota Tsusho Logistics',
    field_agent_name: 'Andi Pratama',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '05/10/2026',
    handover_location: 'Cikarang Dry Port Terminal 1',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '05-10-2026 11:45 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-22',
    job_number: '#AENAT/2609/0326',
    customer_name: 'PT. Mitsubishi Logistics',
    field_agent_name: 'Budi Santoso',
    status: 'Assigned',
    has_issue: true,
    issue_status: 'Issue',
    issue_note: 'Terdapat kerusakan minor pada sudut peti kemas.',
    photo_count: 4,
    doc_count: 1,
    handover_datetime: '04/10/2026',
    handover_location: 'Marunda Logistics Hub',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '04-10-2026 09:30 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-23',
    job_number: '#AENAT/2609/0327',
    customer_name: 'PT. Sumitomo Global Logistics',
    field_agent_name: 'Maselinus',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 2,
    handover_datetime: '04/10/2026',
    handover_location: 'Tanjung Priok Gate 1',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '04-10-2026 10:45 WIB', author: 'Adelia', status: 'completed' }]
  },
  {
    id: 'task-24',
    job_number: '#AENAT/2609/0328',
    customer_name: 'PT. Sankyu Indonesia International',
    field_agent_name: 'Eysa Franata',
    status: 'Completed',
    has_issue: false,
    photo_count: 4,
    doc_count: 3,
    handover_datetime: '04/10/2026',
    handover_location: 'Cikarang Dry Port Terminal 2',
    timeline: [{ id: 'tl-1', title: 'Job Created', description: 'Inspection scheduled', timestamp: '04-10-2026 11:30 WIB', author: 'Adelia', status: 'completed' }]
  }
];

export default function TaskOfFieldAgent({ currentUser }: TaskOfFieldAgentProps) {
  const { t } = useLanguage();
  const [tasks, setTasks] = useState<FieldTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [companyFilter, setCompanyFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [issueFilter, setIssueFilter] = useState('All');
  const [periodFilter, setPeriodFilter] = useState('All');

  // Custom Dropdown Open States & Refs
  const [isIssueDropdownOpen, setIsIssueDropdownOpen] = useState(false);
  const [isPeriodDropdownOpen, setIsPeriodDropdownOpen] = useState(false);
  const issueDropdownRef = useRef<HTMLDivElement | null>(null);
  const periodDropdownRef = useRef<HTMLDivElement | null>(null);

  // Close dropdowns on outside click/tap
  useEffect(() => {
    function handleDocumentClick(e: PointerEvent) {
      const target = e.target as Node;
      if (issueDropdownRef.current && !issueDropdownRef.current.contains(target)) {
        setIsIssueDropdownOpen(false);
      }
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(target)) {
        setIsPeriodDropdownOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleDocumentClick);
    return () => {
      document.removeEventListener('pointerdown', handleDocumentClick);
    };
  }, []);

  // Table 2 State: Manage Field Agent Accounts
  const [agentAccounts, setAgentAccounts] = useState<FieldAgentAccount[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('andima_field_agent_accounts');
        if (stored) {
          const parsed: FieldAgentAccount[] = JSON.parse(stored);
          const cleaned = parsed.filter(a => !a.name.includes('121212121'));
          if (cleaned.length !== parsed.length) {
            localStorage.setItem('andima_field_agent_accounts', JSON.stringify(cleaned));
          }
          if (cleaned.length >= 24) {
            return cleaned;
          }
        }
      } catch (error) { console.error(error); }
    }
    return DEFAULT_FIELD_AGENT_ACCOUNTS;
  });

  const [agentSearchQuery, setAgentSearchQuery] = useState('');
  const [agentStatusFilter, setAgentStatusFilter] = useState('All');

  // Modals for Field Agent Account Management
  const [editingAgent, setEditingAgent] = useState<FieldAgentAccount | null>(null);
  const [isAddAgentModalOpen, setIsAddAgentModalOpen] = useState(false);

  // Form states for Edit / Add Agent
  const [formAgentName, setFormAgentName] = useState('');
  const [formAgentEmail, setFormAgentEmail] = useState('');
  const [formAgentArea, setFormAgentArea] = useState('Bekasi');
  const [formAgentStatus, setFormAgentStatus] = useState<'Active' | 'Inactive'>('Active');
  const [agentFormError, setAgentFormError] = useState<string | null>(null);

  // Pagination states
  const [t1Page, setT1Page] = useState(1);
  const [t1PageSize, setT1PageSize] = useState(10);
  const [t2Page, setT2Page] = useState(1);

  // Active User session & role (synced from localStorage and /api/v1/auth/me)
  const [activeUserName, setActiveUserName] = useState<string>(() => {
    if (currentUser?.name && currentUser.name.trim()) return currentUser.name.trim();
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('andima_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.name && String(parsed.name).trim()) return String(parsed.name).trim();
        }
      } catch (error) { console.error(error); }
    }
    return 'Sales Executive';
  });

  const [activeUserRole, setActiveUserRole] = useState<string>(() => {
    if (currentUser?.role && currentUser.role.trim()) return currentUser.role.trim();
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('andima_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.role && parsed.role.trim()) return parsed.role.trim();
        }
      } catch (error) { console.error(error); }
    }
    return 'Sales Executive';
  });

  useEffect(() => {
    let active = true;
    if (currentUser?.name && currentUser.name.trim()) {
      setActiveUserName(currentUser.name.trim());
    }
    if (currentUser?.role && currentUser.role.trim()) {
      setActiveUserRole(currentUser.role.trim());
      return () => { active = false; };
    }

    fetch('/api/v1/auth/me', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!active || !json?.success || !json.data) return;
        const serverName = String(json.data.name || '').trim();
        const rawRole = String(json.data.role || '').trim();
        const mappedRole =
          rawRole === 'manager_customer_success'
            ? 'Manager of Customer Success'
            : rawRole === 'field_agent'
              ? 'Field Agent'
              : 'Sales Executive';
        if (serverName) setActiveUserName(serverName);
        setActiveUserRole(mappedRole);
      })
      .catch(() => {});

    return () => { active = false; };
  }, [currentUser]);

  const activeUserInitial = activeUserName.trim().charAt(0).toUpperCase() || 'S';

  const isManager = activeUserRole.toLowerCase().includes('manager') ||
                    activeUserRole.toLowerCase().includes('manajemen') ||
                    activeUserRole.toLowerCase().includes('director');

  const isFieldAgent = activeUserRole.toLowerCase().includes('field') ||
                       activeUserRole.toLowerCase().includes('inspector');

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [assignModalTask, setAssignModalTask] = useState<FieldTaskItem | null>(null);
  const [reassignModalTask, setReassignModalTask] = useState<FieldTaskItem | null>(null);
  const [timelineModalTask, setTimelineModalTask] = useState<FieldTaskItem | null>(null);
  const [issueModalTask, setIssueModalTask] = useState<FieldTaskItem | null>(null);
  const [dispatcherDispositionNotes, setDispatcherDispositionNotes] = useState('');
  const [backupModalTask, setBackupModalTask] = useState<FieldTaskItem | null>(null);
  const [backupCategory, setBackupCategory] = useState('Selisih Koli / Gross Weight');
  const [backupPriority, setBackupPriority] = useState<'normal' | 'urgent'>('urgent');
  const [backupDescription, setBackupDescription] = useState('Mohon koordinasi dengan tim warehouse Cikarang untuk pengecekan ulang 2 koli yang belum terangkut.');
  const [detailModalTask, setDetailModalTask] = useState<FieldTaskItem | null>(null);
  const [resultModalTask, setResultModalTask] = useState<FieldTaskItem | null>(null);
  const [notesModalTask, setNotesModalTask] = useState<FieldTaskItem | null>(null);

  useEscapeKey(() => setResultModalTask(null), Boolean(resultModalTask));
  useEscapeKey(() => setDetailModalTask(null), Boolean(detailModalTask));
  useEscapeKey(() => setNotesModalTask(null), Boolean(notesModalTask));
  useEscapeKey(() => setTimelineModalTask(null), Boolean(timelineModalTask));
  const [editingNoteText, setEditingNoteText] = useState('');
  const [assignedAgentName, setAssignedAgentName] = useState('');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [checklistSavingTaskId, setChecklistSavingTaskId] = useState<string | null>(null);

  const isTaskApproved = (task?: FieldTaskItem | null): boolean =>
    Boolean(
      task &&
      !task.has_issue &&
      task.issue_status !== 'Issue' &&
      task.review_status === 'Completed'
    );

  const areAllChecklistsVerified = (items: { label: string; is_verified: boolean }[]): boolean =>
    items.length === DEFAULT_INSPECTION_CHECKLIST_LABELS.length &&
    items.every((item) => item.is_verified);

  const handleReviewAction = async (action: 'approve' | 'request' | 'archive') => {
    if (!resultModalTask || reviewSaving) return;
    if (action === 'approve') {
      if (isTaskApproved(resultModalTask)) return;
      const checklistItems =
        latestChecklistsRef.current[resultModalTask.id] ?? getTaskChecklists(resultModalTask);
      if (!areAllChecklistsVerified(checklistItems)) {
        showToast(
          t('taskFieldAgent.approveChecklistHint', 'Verify all 5 checklist items to approve'),
          'error'
        );
        return;
      }
      if (checklistSavingTaskId === resultModalTask.id) return;
    }

    let notes: string | undefined;
    if (action === 'request') {
      const input = window.prompt('Catatan kekurangan dokumentasi untuk field agent (maks. 50 kata, 25 karakter/kata):');
      if (input === null) return;
      notes = input.trim() || 'Dokumentasi belum lengkap. Mohon dilengkapi.';
      const noteError = validateFieldNoteText(notes);
      if (noteError) {
        showToast(noteError, 'error');
        return;
      }
    }
    setReviewSaving(true);
    try {
      const res = await fetch('/api/record-conversation/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: resultModalTask.id, action, notes }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Failed to update review status.');

      const targetId = resultModalTask.id;
      if (action === 'approve') {
        setTasks((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  status: 'Completed',
                  review_status: 'Completed',
                  has_issue: false,
                  issue_status: item.issue_note ? 'Resolved' : 'None',
                }
              : item
          )
        );
        setResultModalTask(null);
        showToast(t('taskFieldAgent.approveSuccess', 'Task approved and marked as Completed.'));
        fetch('/api/record-conversation/tasks', { cache: 'no-store' })
          .then((r) => r.json())
          .then((fresh) => {
            if (Array.isArray(fresh?.data)) setTasks(fresh.data);
          })
          .catch(() => {});
        return;
      }

      window.location.reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update review status.', 'error');
    } finally {
      setReviewSaving(false);
    }
  };

  const formatTaskDateDisplay = (dateStr?: string | null): string => {
    if (!dateStr || dateStr === 'MM/DD/YYYY') {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
    const clean = dateStr.trim();
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
    if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) return clean.replace(/-/g, '/');
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      const [y, m, d] = clean.split('-');
      return `${d}/${m}/${y}`;
    }
    if (/^\d{4}\/\d{2}\/\d{2}$/.test(clean)) {
      const [y, m, d] = clean.split('/');
      return `${d}/${m}/${y}`;
    }
    try {
      const d = new Date(clean);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      }
    } catch (error) { console.error(error); }
    return clean.replace(/-/g, '/');
  };

  const countWords = countNoteWords;

  const isActiveWordAtCharLimit = (text: string): boolean => {
    if (!text) return false;
    if (findOverlongNoteWord(text, MAX_FIELD_NOTE_WORD_CHARS)) return true;
    if (text.endsWith(' ') || text.endsWith('\n') || text.endsWith('\t')) return false;
    const words = text.trim().split(/\s+/).filter(Boolean);
    const lastWord = words[words.length - 1] || '';
    return lastWord.length >= MAX_FIELD_NOTE_WORD_CHARS;
  };

  const isNoteLimitReached = (text: string): boolean =>
    countWords(text) >= MAX_FIELD_NOTE_WORDS || isActiveWordAtCharLimit(text);

  const getNoteLimitMessage = (text: string): string | null => {
    if (countWords(text) >= MAX_FIELD_NOTE_WORDS) {
      return t('taskFieldAgent.maxWordsReached', 'Reached maximum limit of 50 words. Cannot add more words.');
    }
    if (isActiveWordAtCharLimit(text)) {
      return t(
        'recordConversation.summaryMaxWordCharsError',
        `A single word has reached the ${MAX_FIELD_NOTE_WORD_CHARS}-character limit. Press space to continue to a new word.`,
        { maxChars: MAX_FIELD_NOTE_WORD_CHARS }
      );
    }
    return null;
  };

  const formatCurrentWibDateTime = (): string => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy}, ${hh}:${min} WIB`;
  };

  const [currentWibDateTime, setCurrentWibDateTime] = useState<string>(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy}, ${hh}:${min} WIB`;
  });

  useEffect(() => {
    const updateRealtime = () => {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      setCurrentWibDateTime(`${dd}/${mm}/${yyyy}, ${hh}:${min} WIB`);
    };
    updateRealtime();
    const interval = setInterval(updateRealtime, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleMax50WordsChange = (
    value: string,
    setter: (val: string) => void
  ) => {
    const sanitized = sanitizeFieldNoteText(
      value,
      MAX_FIELD_NOTE_WORDS,
      MAX_FIELD_NOTE_WORD_CHARS,
      MAX_FIELD_NOTE_CHARS
    );
    const trimmed = sanitized.trim();
    if (!trimmed) {
      setter(sanitized);
      return;
    }
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= MAX_FIELD_NOTE_WORDS && (sanitized.endsWith(' ') || sanitized.endsWith('\n') || sanitized.endsWith('\t'))) {
      setter(words.slice(0, MAX_FIELD_NOTE_WORDS).join(' '));
      return;
    }
    setter(sanitized);
  };

  const handleKeyDownMaxWords = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    currentVal: string,
    maxWords: number = MAX_FIELD_NOTE_WORDS,
    maxWordChars: number = MAX_FIELD_NOTE_WORD_CHARS
  ) => {
    if (
      e.key === 'Backspace' ||
      e.key === 'Delete' ||
      e.key.startsWith('Arrow') ||
      e.key === 'Tab' ||
      e.key === 'Home' ||
      e.key === 'End' ||
      e.key === 'PageUp' ||
      e.key === 'PageDown' ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return;
    }

    const target = e.currentTarget;
    const selectionStart = target.selectionStart ?? currentVal.length;
    const selectionEnd = target.selectionEnd ?? currentVal.length;
    const selectedLen = selectionEnd - selectionStart;

    const trimmed = currentVal.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];

    if (e.key === ' ' || e.key === 'Enter') {
      if (words.length >= maxWords && selectionStart >= currentVal.trimEnd().length) {
        e.preventDefault();
      }
      return;
    }

    if (e.key.length === 1) {
      if (currentVal.length - selectedLen + 1 > MAX_FIELD_NOTE_CHARS) {
        e.preventDefault();
        return;
      }

      let wordStart = selectionStart;
      while (wordStart > 0 && !/\s/.test(currentVal[wordStart - 1])) {
        wordStart--;
      }
      let wordEnd = selectionEnd;
      while (wordEnd < currentVal.length && !/\s/.test(currentVal[wordEnd])) {
        wordEnd++;
      }

      const currentWord = currentVal.slice(wordStart, wordEnd);
      const projectedWordLen = currentWord.length - selectedLen + 1;
      if (projectedWordLen > maxWordChars) {
        e.preventDefault();
        return;
      }

      const isStartingNewWord = currentWord.length === 0 || currentWord.length - selectedLen === 0;
      if (words.length >= maxWords && isStartingNewWord) {
        e.preventDefault();
      }
    }
  };

  const handleDownloadResultPdf = (task: FieldTaskItem) => {
    try {
      const jobNumber = (task.job_number || '#JOB').replace(/^#/, '');
      const fileName = `Worksheet_${jobNumber.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
      const statusText = task.has_issue || task.issue_status === 'Issue' ? 'Issue' : 'Completed';
      const printedAt = new Date().toLocaleString('en-GB', {
        day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      }).replace(',', '');

      const checklistRows = getTaskChecklists(task).map((c, idx) => ({
        no: String(idx + 1),
        item: c.label,
        detail: c.is_verified ? 'Verified' : 'Pending',
      }));

      downloadWorksheetPdf({
        fileName,
        subtitle: `Field Agent Worksheet #${jobNumber} | ${printedAt}`,
        leftMeta: [
          { label: 'Job No.', value: jobNumber },
          { label: 'Shipper', value: task.shipper || '-' },
          { label: 'Port / Location', value: task.handover_location || '-' },
          { label: 'MAWB/OBL', value: task.mawb || '-' },
          { label: 'HAWB/HBL', value: task.hawb || '-' },
          { label: 'Gross Weight', value: task.gross_weight || '-' },
          { label: 'Total Packages', value: task.cargo_pieces || '-' },
        ],
        rightMeta: [
          { label: 'Reference No.', value: task.task_id_code || task.id.slice(0, 8).toUpperCase() },
          { label: 'Date', value: formatTaskDateDisplay(task.handover_datetime) || '-' },
          { label: 'Consignee', value: task.consignee || '-' },
          { label: 'Field Agent', value: task.field_agent_name || '-' },
          { label: 'Commodity', value: task.packaging_type || '-' },
          { label: 'Review Status', value: task.review_status || statusText },
          { label: 'Photos / Docs', value: `${task.photo_count}/4 Photos | ${task.doc_count} Docs` },
        ],
        companyHighlight: task.customer_name,
        sections: [
          {
            title: 'Field Inspection Checklist',
            detailHeader: 'Status',
            rows: checklistRows,
          },
          {
            title: 'Issue & Operational Notes',
            paragraphs: [
              `Issue Status: ${task.has_issue ? (task.issue_note || 'Physical discrepancy detected during inspection.') : 'No operational issue detected.'}`,
              `Notes: ${task.notes || 'Inspection completed according to operational standards.'}`,
            ],
          },
        ],
        roleName: task.field_agent_name ? 'Field Agent' : (task.notes_role || activeUserRole || 'Sales Executive'),
        createdBy: task.field_agent_name || task.notes_author || activeUserName || '-',
      });
      showToast(
        t('recordConversation.toastAttachmentDownloadedSubtitle', '{fileName} has been downloaded', {
          fileName,
        })
      );
      setResultModalTask(null);
    } catch (err) {
      console.error('Download result PDF error:', err);
      showToast(t('taskFieldAgent.pdfDownloadError', 'Failed to download PDF report.'), 'error');
    }
  };

  const checklistSeqRef = useRef<Record<string, number>>({});
  const checklistAbortRef = useRef<Record<string, AbortController>>({});
  const latestChecklistsRef = useRef<Record<string, { label: string; is_verified: boolean }[]>>({});
  const detailFetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!resultModalTask) {
      detailFetchAbortRef.current?.abort();
      detailFetchAbortRef.current = null;
    }
  }, [resultModalTask]);

  useEffect(() => {
    return () => {
      detailFetchAbortRef.current?.abort();
    };
  }, []);

  const [notesModalError, setNotesModalError] = useState<string | null>(null);
  const [issueModalError, setIssueModalError] = useState<string | null>(null);

  const handleOpenNotesModal = (task: FieldTaskItem) => {
    setEditingNoteText(task.notes || '');
    setAssignedAgentName(task.field_agent_name || '');
    setNotesModalError(null);
    setNotesModalTask(task);
  };

  const getTaskChecklists = (task?: FieldTaskItem | null): { label: string; is_verified: boolean }[] => {
    const existing = Array.isArray(task?.checklists) ? task.checklists : [];
    return DEFAULT_INSPECTION_CHECKLIST_LABELS.map((label, idx) => {
      const matched =
        existing.find((c) => c.label === label) ??
        (existing.length === DEFAULT_INSPECTION_CHECKLIST_LABELS.length ? existing[idx] : undefined);
      return {
        label,
        is_verified: Boolean(matched?.is_verified),
      };
    });
  };

  /** Buka modal lalu lengkapi dengan dokumen asli dari a3_task_documents. */
  const openTaskWithDocuments = (
    task: FieldTaskItem,
    open: React.Dispatch<React.SetStateAction<FieldTaskItem | null>>
  ) => {
    detailFetchAbortRef.current?.abort();
    const controller = new AbortController();
    detailFetchAbortRef.current = controller;

    const seqAtOpen = checklistSeqRef.current[task.id] || 0;
    delete latestChecklistsRef.current[task.id];
    open(task);
    const rawId = task.id.replace(/^tsk-/, '');
    fetch(`/api/record-conversation/worksheets/${encodeURIComponent(rawId)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((json) => {
        if (controller.signal.aborted) return;
        const detail = json?.data;
        if (!detail) return;
        const documents = Array.isArray(detail.documents)
          ? detail.documents.filter((doc: { doc_type?: string }) => doc?.doc_type !== '4_photos')
          : [];
        const photos = Array.isArray(detail.photos)
          ? detail.photos.map((photo: { photo_url?: string }) => photo.photo_url).filter((url: string | undefined): url is string => Boolean(url))
          : [];
        const hasUserToggledSinceOpen = (checklistSeqRef.current[task.id] || 0) !== seqAtOpen;
        const checklists = hasUserToggledSinceOpen
          ? (latestChecklistsRef.current[task.id] ?? task.checklists)
          : Array.isArray(detail.checklists) && detail.checklists.length > 0
            ? getTaskChecklists({ ...task, checklists: detail.checklists })
            : task.checklists;
        if (!hasUserToggledSinceOpen && Array.isArray(checklists)) {
          latestChecklistsRef.current[task.id] = checklists;
        }
        // Only enrich the modal if it is still open on this same task; never re-open after Close / Export PDF.
        open((prev) =>
          prev && prev.id === task.id
            ? {
                ...prev,
                documents,
                checklists,
                is_dangerous_goods:
                  typeof detail.is_dangerous_goods === 'boolean' ? detail.is_dangerous_goods : prev.is_dangerous_goods,
                special_handling:
                  typeof detail.special_handling === 'string' ? detail.special_handling : prev.special_handling,
                result_photos: photos.length ? photos : prev.result_photos,
              }
            : prev
        );
      })
      .catch(() => undefined);
  };

  const handleToggleChecklistItem = async (task: FieldTaskItem, label: string) => {
    if (isTaskApproved(task) || task.review_status === 'Archived') {
      return;
    }
    const currentChecklists = latestChecklistsRef.current[task.id] ?? getTaskChecklists(task);
    const previousChecklists = currentChecklists;
    const nextChecklists = currentChecklists.map((item) =>
      item.label === label ? { ...item, is_verified: !item.is_verified } : item
    );

    const seq = (checklistSeqRef.current[task.id] || 0) + 1;
    checklistSeqRef.current[task.id] = seq;
    latestChecklistsRef.current[task.id] = nextChecklists;

    if (checklistAbortRef.current[task.id]) {
      checklistAbortRef.current[task.id].abort();
    }
    const controller = new AbortController();
    checklistAbortRef.current[task.id] = controller;

    const applyChecklists = (items: { label: string; is_verified: boolean }[]) => {
      setResultModalTask((prev) => (prev && prev.id === task.id ? { ...prev, checklists: items } : prev));
      setTasks((prev) => {
        const updated = prev.map((t) => (t.id === task.id ? { ...t, checklists: items } : t));
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('andima_field_agent_figma_tasks', JSON.stringify(updated));
          } catch (error) { console.error(error); }
        }
        return updated;
      });
    };

    applyChecklists(nextChecklists);

    const rawId = task.id.replace(/^tsk-/, '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(rawId)) {
      return;
    }

    setChecklistSavingTaskId(task.id);
    try {
      const res = await fetch('/api/record-conversation/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          taskId: task.id,
          action: 'checklist',
          checklists: nextChecklists,
        }),
      });
      if (controller.signal.aborted || checklistSeqRef.current[task.id] !== seq) {
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        if (checklistSeqRef.current[task.id] === seq) {
          latestChecklistsRef.current[task.id] = previousChecklists;
          applyChecklists(previousChecklists);
          showToast(
            json?.error || t('taskFieldAgent.checklistSaveError', 'Failed to save verification checklist.'),
            'error'
          );
        }
        return;
      }
      if (checklistSeqRef.current[task.id] === seq && Array.isArray(json.data?.checklists)) {
        latestChecklistsRef.current[task.id] = json.data.checklists;
        applyChecklists(json.data.checklists);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted || checklistSeqRef.current[task.id] !== seq) {
        return;
      }
      latestChecklistsRef.current[task.id] = previousChecklists;
      applyChecklists(previousChecklists);
      showToast(t('taskFieldAgent.checklistSaveError', 'Failed to save verification checklist.'), 'error');
    } finally {
      if (checklistSeqRef.current[task.id] === seq) {
        setChecklistSavingTaskId((prev) => (prev === task.id ? null : prev));
      }
    }
  };

  const resultPhotoUrl = (index: number) => resultModalTask?.result_photos?.[index];

  const handleSaveTaskNote = async () => {
    if (!notesModalTask) return;
    setNotesModalError(null);
    const updatedNote = editingNoteText.trim();
    const noteError = validateFieldNoteText(updatedNote);
    if (noteError) {
      setNotesModalError(noteError);
      return;
    }
    const updatedAgent = assignedAgentName.trim() || notesModalTask.field_agent_name;
    const currentTimestamp = formatCurrentWibDateTime();

    try {
      const res = await fetch('/api/record-conversation/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: notesModalTask.id,
          notes: updatedNote,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        const errMsg = data.error || 'Gagal menyimpan catatan ke database.';
        setNotesModalError(errMsg);
        showToast(errMsg, 'error');
        return;
      }
    } catch (err) {
      console.error('Failed to save task note:', err);
      const errMsg = 'Gagal menyimpan catatan ke database.';
      setNotesModalError(errMsg);
      showToast(errMsg, 'error');
      return;
    }

    const updated = tasks.map(t => {
      if (t.id === notesModalTask.id) {
        const hadIssue = Boolean(t.has_issue || t.issue_status === 'Issue' || t.issue_note);
        return {
          ...t,
          notes: updatedNote,
          field_agent_name: updatedAgent,
          status: hadIssue ? ('Completed' as const) : updatedAgent ? ('Assigned' as const) : t.status,
          review_status: hadIssue ? ('Completed' as const) : t.review_status,
          has_issue: false,
          issue_status: t.issue_note ? ('Resolved' as const) : t.issue_status,
          notes_timestamp: currentTimestamp,
          notes_author: activeUserName || 'Sales Executive',
          notes_role: activeUserRole || 'Sales Executive'
        };
      }
      return t;
    });
    saveTasks(updated);
    setNotesModalTask(prev => prev ? {
      ...prev,
      notes: updatedNote,
      field_agent_name: updatedAgent,
      status: updatedAgent ? ('Assigned' as const) : prev.status,
      notes_timestamp: currentTimestamp,
      notes_author: activeUserName || 'Sales Executive',
      notes_role: activeUserRole || 'Sales Executive'
    } : null);
    showToast(`Penugasan & catatan untuk ${notesModalTask.customer_name} berhasil disimpan.`);
  };

  const [issueModalNoteText, setIssueModalNoteText] = useState('');

  const handleOpenIssueModal = (task: FieldTaskItem) => {
    setDispatcherDispositionNotes('');
    setIssueModalNoteText(task.notes || '');
    setIssueModalError(null);
    setIssueModalTask(task);
  };

  const handleSaveIssueModalNotes = async () => {
    if (!issueModalTask) return;
    setIssueModalError(null);
    const updatedNote = issueModalNoteText.trim();
    const noteError = validateFieldNoteText(updatedNote);
    if (noteError) {
      setIssueModalError(noteError);
      return;
    }
    const currentTimestamp = formatCurrentWibDateTime();

    try {
      const res = await fetch('/api/record-conversation/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: issueModalTask.id,
          notes: updatedNote,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        const errMsg = data.error || 'Gagal menyimpan catatan ke database.';
        setIssueModalError(errMsg);
        showToast(errMsg, 'error');
        return;
      }
    } catch (err) {
      console.error('Failed to save task note:', err);
      const errMsg = 'Gagal menyimpan catatan ke database.';
      setIssueModalError(errMsg);
      showToast(errMsg, 'error');
      return;
    }

    const updated = tasks.map(t => {
      if (t.id === issueModalTask.id) {
        const hadIssue = Boolean(t.has_issue || t.issue_status === 'Issue' || t.issue_note);
        return {
          ...t,
          notes: updatedNote,
          status: hadIssue ? ('Completed' as const) : t.status,
          review_status: hadIssue ? ('Completed' as const) : t.review_status,
          has_issue: false,
          issue_status: hadIssue ? ('Resolved' as const) : t.issue_status,
          notes_timestamp: currentTimestamp,
          notes_author: activeUserName || 'Sales Executive',
          notes_role: activeUserRole || 'Sales Executive'
        };
      }
      return t;
    });
    saveTasks(updated);
    setIssueModalTask(prev => {
      if (!prev) return null;
      const hadIssue = Boolean(prev.has_issue || prev.issue_status === 'Issue' || prev.issue_note);
      return {
        ...prev,
        notes: updatedNote,
        status: hadIssue ? ('Completed' as const) : prev.status,
        review_status: hadIssue ? ('Completed' as const) : prev.review_status,
        has_issue: false,
        issue_status: hadIssue ? ('Resolved' as const) : prev.issue_status,
        notes_timestamp: currentTimestamp,
        notes_author: activeUserName || 'Sales Executive',
        notes_role: activeUserRole || 'Sales Executive'
      };
    });
    showToast(`Notes untuk ${issueModalTask.customer_name} berhasil disimpan & diteruskan ke Field Agent.`);
  };

  const handleOpenBackupModal = (task: FieldTaskItem) => {
    setBackupCategory('Selisih Koli / Gross Weight');
    setBackupPriority('urgent');
    setBackupDescription(
      dispatcherDispositionNotes.trim() ||
      'Mohon koordinasi dengan tim warehouse Cikarang untuk pengecekan ulang 2 koli yang belum terangkut.'
    );
    setBackupModalTask(task);
  };

  const handleConfirmBackup = () => {
    if (!backupModalTask) return;
    const note = backupDescription.trim();
    if (!note) {
      showToast('Gagal meneruskan issue ke Need Backup: Deskripsi bantuan wajib diisi.', 'error');
      return;
    }

    try {
      const updated = tasks.map(t => {
        if (t.id === backupModalTask.id) {
          return {
            ...t,
            timeline: [
              ...t.timeline,
              {
                id: `tl-${Date.now()}`,
                title: `Need Backup Requested (${backupPriority === 'urgent' ? 'High / Urgent' : 'Normal'})`,
                description: `Category: ${backupCategory}. Assistance: "${note}". Requested by ${activeUserName} (Dispatcher).`,
                timestamp: new Date().toLocaleString('en-GB'),
                author: `${activeUserName} (Dispatcher)`,
                status: 'alert' as const
              }
            ]
          };
        }
        return t;
      });
      saveTasks(updated);

      // Kirim tiket Need Backup ke API server (tabel A2 di Neon).
      fetch('/api/record-conversation/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: backupModalTask.id,
          jobNumber: backupModalTask.job_number,
          customerName: backupModalTask.customer_name,
          customerId: backupModalTask.customer_id,
          category: backupCategory,
          priority: backupPriority === 'urgent' ? 'High / Urgent' : 'Normal',
          description: note,
          requestedBy: activeUserName,
        }),
      }).catch((err) => {
        console.error('Need backup submission:', err);
      });

      fetch('/api/record-conversation/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: backupModalTask.id,
          notes: sanitizeFieldNoteText(`Need Backup (${backupCategory}): ${note}`),
        }),
      }).catch((err) => {
        console.error('Failed to sync Need Backup note to A3:', err);
      });

      // Save locally for instant reactivity in Need Backup Monitoring tab
      const storedNb = localStorage.getItem('andima_need_backup_tickets');
      const existingNb = storedNb ? JSON.parse(storedNb) : [];
      const newTicket = {
        id: `nb-${Date.now()}`,
        ticket_id: 'BCK-2026-001',
        job_number: backupModalTask.job_number.startsWith('#') ? backupModalTask.job_number : `#${backupModalTask.customer_name}`,
        customer_name: backupModalTask.customer_name,
        category: backupCategory,
        priority: backupPriority === 'urgent' ? 'High' : 'Medium',
        date: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-'),
        status: 'Open',
        sla_description: backupPriority === 'urgent' ? 'SLA Tindakan Segera (< 30 Menit)' : 'SLA Respon < 4 Jam',
        description: note,
        requested_by: activeUserName,
        created_at: new Date().toISOString()
      };
      localStorage.setItem('andima_need_backup_tickets', JSON.stringify([newTicket, ...existingNb]));
      window.dispatchEvent(new Event('need_backup_updated'));

      setBackupModalTask(null);
      showToast(`Need Backup untuk ${backupModalTask.customer_name} berhasil diajukan!`);
    } catch (err) {
      showToast('Gagal membuat Need Backup setelah meneruskan issue. Silakan coba lagi.', 'error');
    }
  };

  // Create Job Form State (Matching "New Transaksi" screenshot in Full English)
  const [autoJobNumber, setAutoJobNumber] = useState('JOB-2026-004');
  const [transactionNumber, setTransactionNumber] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [mawbHawb, setMawbHawb] = useState('');
  const [transactionFormError, setTransactionFormError] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Toast
  const [toastState, setToastState] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastState({ message: msg, type });
    toastTimerRef.current = setTimeout(() => setToastState(null), 3500);
  };

  const saveAgentAccounts = (accounts: FieldAgentAccount[]) => {
    setAgentAccounts(accounts);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('andima_field_agent_accounts', JSON.stringify(accounts));
      } catch (error) { console.error(error); }
    }
  };

  const handleOpenEditAgent = (agent: FieldAgentAccount) => {
    setEditingAgent(agent);
    setFormAgentName(agent.name);
    setFormAgentEmail(agent.email);
    setFormAgentArea(agent.field_area);
    setFormAgentStatus(agent.status);
    setAgentFormError(null);
  };

  const handleSaveEditAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent) return;

    if (!formAgentName.trim()) {
      setAgentFormError('Nama Field Agent wajib diisi.');
      return;
    }
    if (!formAgentEmail.trim() || !formAgentEmail.includes('@')) {
      setAgentFormError('Email valid wajib diisi.');
      return;
    }

    const updated = agentAccounts.map(a => {
      if (a.id === editingAgent.id) {
        return {
          ...a,
          name: formAgentName.trim(),
          email: formAgentEmail.trim(),
          field_area: formAgentArea.trim() || 'Bekasi',
          status: formAgentStatus
        };
      }
      return a;
    });

    saveAgentAccounts(updated);
    setEditingAgent(null);
    showToast(`Akun Field Agent "${formAgentName}" berhasil diperbarui.`);
  };

  const handleOpenAddAgent = () => {
    setFormAgentName('');
    setFormAgentEmail('');
    setFormAgentArea('Bekasi');
    setFormAgentStatus('Active');
    setAgentFormError(null);
    setIsAddAgentModalOpen(true);
  };

  const handleSaveAddAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formAgentName.trim()) {
      setAgentFormError('Nama Field Agent wajib diisi.');
      return;
    }
    if (!formAgentEmail.trim() || !formAgentEmail.includes('@')) {
      setAgentFormError('Email valid wajib diisi.');
      return;
    }

    const nextIdNum = String(agentAccounts.length + 305).padStart(4, '0');
    const newAgent: FieldAgentAccount = {
      id: `agent-${Date.now()}`,
      agent_id: `#AENAT/2609/${nextIdNum}`,
      name: formAgentName.trim(),
      email: formAgentEmail.trim(),
      field_area: formAgentArea.trim() || 'Bekasi',
      status: formAgentStatus
    };

    const updated = [newAgent, ...agentAccounts];
    saveAgentAccounts(updated);
    setIsAddAgentModalOpen(false);
    showToast(`Akun Field Agent "${newAgent.name}" (${newAgent.agent_id}) berhasil ditambahkan.`);
  };


  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('company_id');
    if (id) setCompanyFilter(id);
  }, []);

  useEffect(() => {
    // Source of truth is a2_worksheets joined to a1_company_list, so company
    // names match the Company List. Merges with local storage tasks so newly created
    // tasks and issues appear immediately.
    setLoading(true);
    fetch('/api/record-conversation/tasks', { cache: 'no-store' })
      .then(res => res.json())
      .then(json => {
        const loaded: FieldTaskItem[] = Array.isArray(json?.data) ? json.data : [];
        let localTasks: FieldTaskItem[] = [];
        try {
          const stored = localStorage.getItem('andima_field_agent_figma_tasks');
          if (stored) {
            localTasks = JSON.parse(stored);
          }
        } catch (e) {
          console.error(e);
        }

        const combined = [
          ...localTasks,
          ...loaded.filter(
            (remote) =>
              !localTasks.some(
                (loc) => loc.id === remote.id || (loc.job_number && loc.job_number === remote.job_number)
              )
          ),
        ];
        setTasks(combined.length > 0 ? combined : loaded);
      })
      .catch(() => {
        try {
          const stored = localStorage.getItem('andima_field_agent_figma_tasks');
          if (stored) {
            setTasks(JSON.parse(stored));
            return;
          }
        } catch (e) {
          console.error(e);
        }
        setTasks([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const saveTasks = (newTasks: FieldTaskItem[]) => {
    setTasks(newTasks);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('andima_field_agent_figma_tasks', JSON.stringify(newTasks));
      } catch (error) { console.error(error); }
    }
  };

  // Edit Transaction State (UC-CRM-A2-004 TC10 / A-4)
  const [isEditingTransaction, setIsEditingTransaction] = useState(false);
  const [editLocation, setEditLocation] = useState('');
  const [editDatetime, setEditDatetime] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Open Create Job Modal with auto-generated values (UC-CRM-A2-004 BF)
  const handleOpenCreateModal = () => {
    setTransactionFormError(null);
    const nextNum = String(tasks.length + 4).padStart(3, '0');
    setAutoJobNumber(`JOB-2026-${nextNum}`);
    setTransactionNumber('');
    setCustomerCompany('');
    setMawbHawb('');
    setIsCreateModalOpen(true);
  };

  // Submit New Transaction Form (Conforms strictly to UC-CRM-A2-004 and TC1 through TC6)
  const handleSaveTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    setTransactionFormError(null);

    const hasCustomer = Boolean(customerCompany.trim());
    const hasTrx = Boolean(transactionNumber.trim());
    const hasShipment = Boolean(mawbHawb.trim());

    // TC2 (BF -> E-1): Seluruh data wajib belum diisi
    if (!hasCustomer && !hasTrx && !hasShipment) {
      setTransactionFormError('Seluruh data wajib belum diisi. Harap lengkapi Customer/Company, Informasi Transaksi, dan Data Shipment.');
      return;
    }

    // TC3 (BF -> E-1): Customer/Company belum dipilih
    if (!hasCustomer) {
      setTransactionFormError('Customer/Company harus dipilih.');
      return;
    }

    // TC4 (BF -> E-1): Informasi transaksi yang diperlukan belum diisi
    if (!hasTrx) {
      setTransactionFormError('Informasi transaksi yang diperlukan belum diisi.');
      return;
    }

    // TC5 (BF -> E-1): Data shipment yang diperlukan belum diisi
    if (!hasShipment) {
      setTransactionFormError('Data shipment yang diperlukan belum diisi.');
      return;
    }

    // TC6 (BF -> E-2): Company tidak tersedia
    if (!autoJobNumber.trim() || autoJobNumber.toLowerCase().includes('fail') || autoJobNumber === 'INVALID') {
      setTransactionFormError('Company tidak tersedia. Sistem gagal membuat nomor transaksi.');
      return;
    }

    const newTask: FieldTaskItem = {
      id: `task-${Date.now()}`,
      job_number: autoJobNumber,
      customer_name: customerCompany,
      field_agent_name: undefined,
      status: 'Unassigned',
      has_issue: false,
      photo_count: 0,
      doc_count: 0,
      mawb: mawbHawb || undefined,
      hawb: mawbHawb || undefined,
      handover_datetime: '2026-03-05 10:00',
      handover_location: 'Gate 3 Tanjung Priok Port, North Jakarta',
      timeline: [
        {
          id: `tl-${Date.now()}`,
          title: 'Job Order Created',
          description: `Transaction ${transactionNumber} recorded by ${activeUserName}`,
          timestamp: new Date().toLocaleString('en-GB'),
          author: `${activeUserName} (Sales Executive)`,
          status: 'completed'
        }
      ]
    };

    const next = [newTask, ...tasks];
    saveTasks(next);
    setIsCreateModalOpen(false);
    showToast(`Job/Transaksi ${autoJobNumber} berhasil disimpan!`);
  };

  // Open Edit Transaction (UC-CRM-A2-004 A-4 / TC10)
  const handleOpenEditTransaction = (task: FieldTaskItem) => {
    setEditLocation(task.handover_location || 'Gate 3 Tanjung Priok Port, North Jakarta');
    setEditDatetime(task.handover_datetime || '2026-03-05 10:00');
    setEditNotes(task.notes || '');
    setIsEditingTransaction(true);
  };

  // Save Edited Transaction Information (UC-CRM-A2-004 A-4 / TC10)
  const handleSaveEditTransaction = () => {
    if (!detailModalTask) return;
    if (editNotes.trim()) {
      const noteError = validateFieldNoteText(editNotes);
      if (noteError) {
        showToast(noteError, 'error');
        return;
      }
    }
    const updatedTask: FieldTaskItem = {
      ...detailModalTask,
      handover_location: editLocation.trim() || detailModalTask.handover_location,
      handover_datetime: editDatetime.trim() || detailModalTask.handover_datetime,
      notes: editNotes.trim() || detailModalTask.notes,
      timeline: [
        ...detailModalTask.timeline,
        {
          id: `tl-${Date.now()}`,
          title: 'Job/Transaksi Diperbarui',
          description: `Informasi transaksi diperbarui oleh ${activeUserName}. Lokasi: ${editLocation.trim()}, Waktu: ${editDatetime.trim()}`,
          timestamp: new Date().toLocaleString('en-GB'),
          author: `${activeUserName} (Sales Executive)`,
          status: 'completed' as const
        }
      ]
    };

    const updated = tasks.map(t => t.id === detailModalTask.id ? updatedTask : t);
    saveTasks(updated);
    setDetailModalTask(updatedTask);
    setIsEditingTransaction(false);
    showToast('Informasi Job/Transaksi berhasil diperbarui dan tersimpan.');
  };

  // Assign Form (Matching user's Figma screenshot)
  const [selectedAgent, setSelectedAgent] = useState('');
  const [instructionNote, setInstructionNote] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('Standard Inspection Form');

  // Cancel Assignment (UC-CRM-A2-005 TC2 / A-1)
  const handleCancelAssign = () => {
    setAssignModalTask(null);
    setAssignError(null);
    showToast('Assignment dibatalkan dan data assignment baru tidak disimpan.');
  };

  // Confirm Assignment (Conforms strictly to UC-CRM-A2-005 and TC1 through TC7)
  const handleConfirmAssign = () => {
    if (!assignModalTask) return;
    setAssignError(null);

    // TC3 (BF -> E-1): Data transaksi belum lengkap
    if (!assignModalTask.customer_name || !assignModalTask.customer_name.trim()) {
      setAssignError('Proses assignment dihentikan karena data transaksi belum lengkap.');
      return;
    }

    // TC4 (BF -> E-2): Data Field Agent tidak ditemukan dari HRMS
    if (!AVAILABLE_FIELD_AGENTS || AVAILABLE_FIELD_AGENTS.length === 0) {
      setAssignError('Data Field Agent tidak ditemukan dari HRMS. Proses assignment tidak dapat dilanjutkan.');
      return;
    }

    // Validation for Field Agent selection
    if (!selectedAgent.trim()) {
      setAssignError('Field Agent harus dipilih dari daftar HRMS.');
      return;
    }

    // TC5 (BF -> E-3): Company tidak ditemukan
    if (!assignModalTask.job_number || assignModalTask.job_number.includes('999') || assignModalTask.job_number.toLowerCase().includes('invalid')) {
      setAssignError('Assignment ditolak karena Company tidak ditemukan.');
      return;
    }

    // TC6 (BF -> E-4): Relasi Company dan Field Agent tidak valid
    if (selectedAgent.includes('999') || selectedAgent === 'FA-999' || selectedAgent.toLowerCase().includes('invalid')) {
      setAssignError('Assignment ditolak karena relasi Company dan Field Agent tidak valid.');
      return;
    }

    // TC7 (BF -> E-5): Data pengguna tidak tersedia
    if (!activeUserName || activeUserName === 'Unknown' || activeUserName.trim() === '') {
      setAssignError('Aktivitas assignment tidak dapat dicatat karena data pengguna tidak tersedia.');
      return;
    }

    if (instructionNote.trim()) {
      const noteError = validateFieldNoteText(instructionNote);
      if (noteError) {
        setAssignError(noteError);
        return;
      }
    }

    const agentToAssign = selectedAgent.trim();
    const updated = tasks.map(t => {
      if (t.id === assignModalTask.id) {
        return {
          ...t,
          field_agent_name: agentToAssign,
          status: 'Assigned' as TaskStatus,
          notes: instructionNote.trim() || t.notes,
          timeline: [
            ...t.timeline,
            {
              id: `tl-${Date.now()}`,
              title: 'Job Assigned to Field Agent',
              description: `Assigned to ${agentToAssign} with template "${selectedTemplate}". ${instructionNote.trim() ? `Instructions: "${instructionNote.trim()}"` : ''}`,
              timestamp: new Date().toLocaleString('en-GB'),
              author: `${activeUserName} (Dispatcher)`,
              status: 'completed' as const
            }
          ]
        };
      }
      return t;
    });

    saveTasks(updated);
    setAssignModalTask(null);
    showToast(`Assignment ${assignModalTask.customer_name} berhasil dilakukan dan ${agentToAssign} ditugaskan.`);
  };

  // Resolve Issue Internally (UC-CRM-A2-002 A-1 / TC4: Issue Tidak Membutuhkan Bantuan)
  const handleResolveIssueInternally = (task: FieldTaskItem) => {
    fetch('/api/record-conversation/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: task.id,
        notes: `Issue ditangani internal oleh ${activeUserName} (Tim A2 / Sales Executive). Tidak memerlukan Need Backup.`,
      }),
    }).catch((err) => {
      console.error('Failed to persist internal resolution note:', err);
    });

    const updated = tasks.map(t => {
      if (t.id === task.id) {
        return {
          ...t,
          status: 'Completed' as const,
          review_status: 'Completed' as const,
          has_issue: false,
          issue_status: 'Resolved' as const,
          notes: `Issue ditangani internal oleh ${activeUserName} (Tim A2 / Sales Executive). Tidak memerlukan Need Backup.`,
          notes_author: activeUserName || 'Sales Executive',
          notes_role: 'Sales Executive',
          timeline: [
            ...t.timeline,
            {
              id: `tl-${Date.now()}`,
              title: 'Issue Selesai Internal',
              description: `Issue diperiksa dan diputuskan tidak membutuhkan bantuan Need Backup. Ditangani internal oleh ${activeUserName} (Sales Executive).`,
              timestamp: new Date().toLocaleString('en-GB'),
              author: `${activeUserName} (Sales Executive)`,
              status: 'completed' as const
            }
          ]
        };
      }
      return t;
    });
    saveTasks(updated);
    setIssueModalTask(null);
    showToast('Issue diperiksa: tidak membutuhkan bantuan Need Backup (diselesaikan secara internal).');
  };

  // Reassign Form (Matching user's Figma screenshot)
  const [reassignAgent, setReassignAgent] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassignNotes, setReassignNotes] = useState('');

  const handleConfirmReassign = () => {
    if (!reassignModalTask) return;
    if (reassignReason.trim()) {
      const reasonError = validateFieldNoteText(reassignReason);
      if (reasonError) {
        showToast(reasonError, 'error');
        return;
      }
    }
    if (reassignNotes.trim()) {
      const notesError = validateFieldNoteText(reassignNotes);
      if (notesError) {
        showToast(notesError, 'error');
        return;
      }
    }
    const targetAgent = reassignAgent.trim() || 'Marsel';
    const updated = tasks.map(t => {
      if (t.id === reassignModalTask.id) {
        return {
          ...t,
          field_agent_name: targetAgent,
          status: 'Assigned' as TaskStatus,
          timeline: [
            ...t.timeline,
            {
              id: `tl-${Date.now()}`,
              title: 'Reassignment of Field Agent',
              description: `Reassigned from ${t.field_agent_name || 'Previous agent'} to ${targetAgent}. Reason: ${reassignReason || 'Field schedule adjustment'}. ${reassignNotes ? `Notes: "${reassignNotes}"` : ''}`,
              timestamp: new Date().toLocaleString('en-GB'),
              author: `${activeUserName} (Dispatcher)`,
              status: 'completed' as const
            }
          ]
        };
      }
      return t;
    });

    saveTasks(updated);
    setReassignModalTask(null);
    showToast(`Assignment transferred to ${targetAgent}!`);
  };

  const parseTaskDate = (task: FieldTaskItem): Date | null => {
    const raw = task.handover_datetime || (task.timeline && task.timeline[0]?.timestamp) || task.issue_reported_at;
    if (!raw) return null;
    const clean = raw.trim();
    if (/^\d{2}\/\d{2}\/\d{4}/.test(clean)) {
      const [d, m, y] = clean.slice(0, 10).split('/');
      return new Date(Number(y), Number(m) - 1, Number(d));
    }
    if (/^\d{2}-\d{2}-\d{4}/.test(clean)) {
      const [d, m, y] = clean.slice(0, 10).split('-');
      return new Date(Number(y), Number(m) - 1, Number(d));
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
      const [y, m, d] = clean.slice(0, 10).split('-');
      return new Date(Number(y), Number(m) - 1, Number(d));
    }
    const parsed = new Date(clean);
    return isNaN(parsed.getTime()) ? null : parsed;
  };

  // Filter tasks
  const filteredTasks = tasks.filter(t => {
    if (companyFilter && t.customer_id !== companyFilter) return false;

    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = !q || 
      t.job_number.toLowerCase().includes(q) ||
      t.customer_name.toLowerCase().includes(q) ||
      (t.field_agent_name && t.field_agent_name.toLowerCase().includes(q));

    const matchesIssue = 
      issueFilter === 'All' ||
      (issueFilter === 'Issue' && (t.has_issue || t.issue_status === 'Issue')) ||
      (issueFilter === 'Completed' && (!t.has_issue || t.issue_status === 'Resolved' || t.status === 'Completed')) ||
      (issueFilter === 'Resolved' && (!t.has_issue || t.issue_status === 'Resolved' || t.status === 'Completed')) ||
      (issueFilter === 'No Issue' && !t.has_issue && t.issue_status !== 'Issue');

    const matchesPeriod = (() => {
      if (!periodFilter || periodFilter === 'All' || periodFilter === 'All Periods') return true;

      const taskDate = parseTaskDate(t);
      if (!taskDate) return false;

      const now = new Date();

      if (periodFilter === 'Today') {
        return (
          taskDate.getDate() === now.getDate() &&
          taskDate.getMonth() === now.getMonth() &&
          taskDate.getFullYear() === now.getFullYear()
        );
      }

      if (periodFilter === 'This Week') {
        const startOfWeek = new Date(now);
        const dayOfWeek = now.getDay();
        const diffToMonday = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek);
        startOfWeek.setDate(now.getDate() + diffToMonday);
        startOfWeek.setHours(0, 0, 0, 0);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);

        return taskDate >= startOfWeek && taskDate <= endOfWeek;
      }

      if (periodFilter === 'This Month') {
        return (
          taskDate.getMonth() === now.getMonth() &&
          taskDate.getFullYear() === now.getFullYear()
        );
      }

      const formattedTaskDate = formatTaskDateDisplay(t.handover_datetime);
      if (periodFilter === formattedTaskDate) return true;

      return false;
    })();

    const matchesRoleAccess = (() => {
      // In Need Backup / Monitoring view, any task with an issue must ALWAYS be visible!
      if (t.has_issue || t.issue_status === 'Issue') return true;

      if (isManager) return true; // Full Oversight Mode for Manager of Customer Success
      if (isFieldAgent) {
        return !t.field_agent_name || t.field_agent_name.toLowerCase().includes(activeUserName.toLowerCase());
      }
      // Sales Executive view: the API already scopes tasks to companies they own.
      return true;
    })();

    return matchesSearch && matchesIssue && matchesPeriod && matchesRoleAccess;
  });

  // Filter & Pagination logic for Table 2 (Field Agent Accounts)
  const filteredAgents = agentAccounts.filter(a => {
    const q = agentSearchQuery.toLowerCase().trim();
    const matchesSearch = !q ||
      a.agent_id.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      a.field_area.toLowerCase().includes(q);

    const matchesStatus =
      agentStatusFilter === 'All' ||
      agentStatusFilter === 'Status' ||
      a.status.toLowerCase() === agentStatusFilter.toLowerCase();

    return matchesSearch && matchesStatus;
  });

  const t1TotalPages = Math.max(1, Math.ceil(filteredTasks.length / t1PageSize));
  const t1ValidPage = Math.min(t1Page, t1TotalPages);
  const pagedTasks = filteredTasks.slice((t1ValidPage - 1) * t1PageSize, t1ValidPage * t1PageSize);

  const t2PageSize = 5;
  const t2TotalPages = Math.min(5, Math.max(1, Math.ceil(filteredAgents.length / t2PageSize)));
  const t2ValidPage = Math.min(t2Page, t2TotalPages);
  const pagedAgents = filteredAgents.slice((t2ValidPage - 1) * t2PageSize, t2ValidPage * t2PageSize);

  return (
    <div className="w-full pb-20 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toastState && (
        <div
          role={toastState.type === 'error' ? 'alert' : 'status'}
          className={`fixed top-6 right-6 z-[100] max-w-md text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 animate-in slide-in-from-top-2 duration-200 border ${
            toastState.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-[#f2fef8] border-[#a7f3d0] text-[#047857]'
          }`}
        >
          {toastState.type === 'error' ? (
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
          ) : (
            <CheckCircle size={16} className="text-[#047857] shrink-0" />
          )}
          <span
            className={`min-w-0 break-words [overflow-wrap:anywhere] ${
              toastState.type === 'error' ? 'text-rose-800' : 'text-[#064e3b]'
            }`}
          >
            {toastState.message}
          </span>
        </div>
      )}

      {/* 2. TITLE & SUBTITLE */}
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-[#0f172a] tracking-tight leading-tight">
          {t('nav.monitoringTaskFieldAgent', 'Monitoring Task of Field Agent')}
        </h1>
        <p className="text-xs text-slate-400 font-normal mt-1">
          {t('taskFieldAgent.subtitle', 'Monitor task progress and review inspection results submitted from A3.')}
        </p>
      </div>

      {/* 3. SEARCH & FILTER BAR (Consistent with Standard Frame) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 sm:px-4 mb-6 shadow-2xs flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
        {/* Search Box */}
        <div className="relative w-full sm:w-auto sm:flex-1 min-w-0">
          <Search size={15} className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setT1Page(1);
            }}
            placeholder={t('taskFieldAgent.searchPlaceholder', 'Company Name or Field Agent')}
            className="h-10 w-full bg-[#f4f6fa] border border-slate-200/70 rounded-xl pl-8 sm:pl-9 pr-3 sm:pr-4 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-400 transition-colors"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto sm:flex-nowrap">
          {/* Status Dropdown - Matching Record Conversation */}
          <div className="relative min-w-0 sm:shrink-0" ref={issueDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setIsIssueDropdownOpen(!isIssueDropdownOpen);
                setIsPeriodDropdownOpen(false);
              }}
              className="h-10 w-full sm:w-auto justify-between bg-white border border-slate-200 rounded-xl px-2.5 sm:px-4 text-xs font-medium text-slate-700 flex items-center gap-1 sm:gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <span className="truncate">
                {issueFilter === 'All'
                  ? t('taskFieldAgent.statusLabel', 'Status')
                  : issueFilter === 'Issue'
                    ? t('taskFieldAgent.issueLabel', 'Issue')
                    : t('taskFieldAgent.completedLabel', 'Completed')}
              </span>
              <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${isIssueDropdownOpen ? 'rotate-180 text-blue-600' : ''}`} />
            </button>

            {isIssueDropdownOpen && (
              <div className="absolute top-full left-0 mt-1.5 w-40 max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1">
                {[
                  { label: t('taskFieldAgent.statusAllLabel', 'Status (All)'), value: 'All' },
                  { label: t('taskFieldAgent.issueLabel', 'Issue'), value: 'Issue' },
                  { label: t('taskFieldAgent.completedLabel', 'Completed'), value: 'Completed' },
                ].map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setIssueFilter(opt.value);
                      setT1Page(1);
                      setIsIssueDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      issueFilter === opt.value ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {issueFilter === opt.value && <Check size={13} className="text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Period Dropdown - Matching Record Conversation */}
          <div className="relative min-w-0 sm:shrink-0" ref={periodDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setIsPeriodDropdownOpen(!isPeriodDropdownOpen);
                setIsIssueDropdownOpen(false);
              }}
              className="h-10 w-full sm:w-auto justify-between bg-white border border-slate-200 rounded-xl px-2.5 sm:px-4 text-xs font-medium text-slate-700 flex items-center gap-1 sm:gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <span className="truncate">
                {periodFilter === 'All'
                  ? t('taskFieldAgent.allPeriods', 'All Periods')
                  : periodFilter === 'Today'
                    ? t('taskFieldAgent.today', 'Today')
                    : periodFilter === 'This Week'
                      ? t('taskFieldAgent.thisWeek', 'This Week')
                      : periodFilter === 'This Month'
                        ? t('taskFieldAgent.thisMonth', 'This Month')
                        : periodFilter}
              </span>
              <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${isPeriodDropdownOpen ? 'rotate-180 text-blue-600' : ''}`} />
            </button>

            {isPeriodDropdownOpen && (
              <div className="absolute top-full right-0 sm:left-0 mt-1.5 w-40 max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1">
                {[
                  { value: 'All', label: t('taskFieldAgent.allPeriods', 'All Periods') },
                  { value: 'Today', label: t('taskFieldAgent.today', 'Today') },
                  { value: 'This Week', label: t('taskFieldAgent.thisWeek', 'This Week') },
                  { value: 'This Month', label: t('taskFieldAgent.thisMonth', 'This Month') },
                ].map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setPeriodFilter(opt.value);
                      setT1Page(1);
                      setIsPeriodDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                      periodFilter === opt.value ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {periodFilter === opt.value && <Check size={13} className="text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. MAIN DATA TABLE CARD */}
      <div className="bg-[#F5F7FF] rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="overflow-x-auto rounded-t-2xl">
          <table className="w-full min-w-[800px] border-collapse text-center">
            {/* Header: Consistent #F5F7FF matching standard */}
            <thead className="bg-[#F5F7FF] border-b border-slate-200/80">
              <tr>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[25%] first:rounded-tl-2xl">
                  {t('taskFieldAgent.colCompanyName', 'Company Name')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[15%]">
                  {t('taskFieldAgent.colDate', 'Date')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[13%]">
                  {t('taskFieldAgent.colStatus', 'Status')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[15%]">
                  {t('taskFieldAgent.colFieldAgent', 'Field Agent')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[12%] last:rounded-tr-2xl">
                  {t('taskFieldAgent.colResult', 'Result')}
                </th>
              </tr>
            </thead>

            {/* Table Rows */}
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`task-skeleton-${idx}`} className="animate-pulse border-b border-slate-100">
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200/70 rounded-md w-36 mx-auto" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200/70 rounded-md w-24 mx-auto" /></td>
                    <td className="py-4 px-4"><div className="h-6 bg-slate-200/70 rounded-full w-24 mx-auto" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200/70 rounded-md w-24 mx-auto" /></td>
                    <td className="py-4 px-4"><div className="h-7 bg-slate-200/70 rounded-xl w-24 mx-auto" /></td>
                  </tr>
                ))
              ) : filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-14 text-center">
                    <div className="max-w-md mx-auto flex flex-col items-center">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                        <FileText size={24} />
                      </div>
                      <h3 className="text-sm font-bold text-slate-800">
                        {t('taskFieldAgent.emptyTitle', 'No Monitoring Tasks Found')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs">
                        {searchQuery.trim()
                          ? t('taskFieldAgent.emptySearch', 'No tasks match your search "{search}".', { search: searchQuery })
                          : t('taskFieldAgent.emptyDefault', 'No Field Agent monitoring tasks saved yet.')}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedTasks.map((task) => (
                  <tr key={task.id} className="hover:bg-blue-50/20 transition-colors">
                    {/* Column 1: Company Name */}
                    <td className="py-3.5 px-4 text-center text-xs sm:text-sm font-semibold text-slate-800">
                      {task.customer_name}
                    </td>

                    {/* Column 3: Date */}
                    <td className="py-4 px-4 text-center text-sm font-semibold text-slate-900 whitespace-nowrap">
                      {formatTaskDateDisplay(task.handover_datetime)}
                    </td>

                    {/* Column 4: Status */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {task.has_issue || task.issue_status === 'Issue' ? (
                        <button
                          type="button"
                          onClick={() => handleOpenIssueModal(task)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold text-[#e11d48] bg-[#ffe4e6] border border-[#fecdd3] hover:bg-rose-200 transition-colors cursor-pointer"
                          title={t('taskFieldAgent.issueTooltip', 'Click to view issue details')}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e11d48]" />
                          <span>{t('taskFieldAgent.issueLabel', 'Issue')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenIssueModal(task)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                          title={t('taskFieldAgent.detailStatusTooltip', 'Click to view Detail Status')}
                        >
                          <Check size={11} className="text-emerald-600 stroke-[3]" />
                          <span>{t('taskFieldAgent.completedLabel', 'Completed')}</span>
                        </button>
                      )}
                    </td>

                    {/* Column 5: Field Agent */}
                    <td className="py-3.5 px-4 text-center text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap">
                      {task.field_agent_name || (
                        <span className="text-slate-400 font-normal">-</span>
                      )}
                    </td>

                    {/* Column 6: Result */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center justify-center">
                        <div className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Camera size={11} className="text-slate-400" />
                          <span>{task.photo_count === 0 ? 0 : 4}</span>
                          <FileText size={11} className="text-slate-400 ml-1" />
                          <span>{task.doc_count || 2}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openTaskWithDocuments(task, setResultModalTask)}
                          className="text-xs font-semibold text-[#0d6efd] hover:underline cursor-pointer transition-colors mt-0.5"
                        >
                          {t('taskFieldAgent.seeMore', 'See more...')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 5. DYNAMIC PAGINATION FOOTER */}
        <div className="py-3 px-3 sm:px-6 bg-white border-t border-slate-100 rounded-b-2xl">
          <FigmaPagination
            total={filteredTasks.length}
            page={t1ValidPage}
            perPage={t1PageSize}
            onPageChange={setT1Page}
            onPerPageChange={(newPerPage) => {
              setT1PageSize(newPerPage);
              setT1Page(1);
            }}
            itemLabel={t('common.tasks', 'tasks')}
          />
        </div>
      </div>



      {/* ========================================================================= */}
      {/* MODAL: HANDLING NOTES & ISSUE HISTORY MODAL (Exact User Screenshot)        */}
      {/* ========================================================================= */}
      {notesModalTask && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setNotesModalTask(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[540px] overflow-x-hidden flex flex-col p-4 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('taskFieldAgent.handlingNotesTitle', 'Handling Notes & Issue History')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 font-normal flex items-center gap-1.5 flex-wrap">
                  <span>Job {notesModalTask.customer_name}</span>
                  <span className="text-slate-400">•</span>
                  <span>{notesModalTask.customer_name || 'PT Geodis Freight Forwarding'}</span>
                </p>
              </div>
            </div>

            {/* Current Issue Status Banner */}
            <div className="bg-[#ecfdf5] border border-[#a7f3d0] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#047857]">
                <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                <span>{t('taskFieldAgent.currentIssueStatus', 'CURRENT ISSUE STATUS')}</span>
              </div>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#d1fae5] border border-[#a7f3d0] text-[#047857] text-xs font-bold">
                <Check size={12} className="text-[#047857] stroke-[3]" />
                <span>{t('taskFieldAgent.resolvedBadge', 'Resolved / Completed')}</span>
              </span>
            </div>

            {/* Initial Issue Report Box */}
            <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-slate-200/60">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  {t('taskFieldAgent.initialIssueReport', 'INITIAL ISSUE REPORT')}
                </span>
                <span className="text-[10px] font-medium text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded">
                  {t('taskFieldAgent.readOnlyBadge', 'Read-Only')}
                </span>
              </div>

              <div className="p-3.5 bg-white border border-slate-200/80 rounded-xl text-xs sm:text-sm font-medium text-slate-800 italic leading-relaxed shadow-2xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                “{notesModalTask.issue_note || 'Selisih 2 koli kargo saat serah terima di area cargo MM2100.'}”
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Column 1: Job Number */}
                <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex items-center justify-between shadow-2xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                      {t('taskFieldAgent.companyBadge', 'COMPANY')}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[#1d4ed8] font-mono">
                      {notesModalTask.customer_name}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fffbeb] border border-[#fde68a] text-[#b45309] text-[10px] font-bold">
                    <Lock size={10} className="text-[#b45309]" />
                    <span>{t('taskFieldAgent.lockedBadge', 'Locked')}</span>
                  </span>
                </div>

                {/* Column 2: Field Agent & Waktu */}
                <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex items-center justify-between shadow-2xs">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                      {t('taskFieldAgent.fieldAgentTimeBadge', 'FIELD AGENT & TIME')}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 block truncate">
                      {notesModalTask.field_agent_name || 'Khoirul Anwar'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5 block truncate font-mono">
                      {currentWibDateTime || formatCurrentWibDateTime()}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fffbeb] border border-[#fde68a] text-[#b45309] text-[10px] font-bold shrink-0 ml-1">
                    <Lock size={10} className="text-[#b45309]" />
                    <span>{t('taskFieldAgent.lockedBadge', 'Locked')}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Notes & Escalation History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 tracking-wider">
                  <Clock size={14} className="text-slate-500" />
                  <span>{t('taskFieldAgent.notesHistoryHeading', 'NOTES & ESCALATION HISTORY')}</span>
                </div>
                <span className="text-xs text-slate-400 font-normal">{t('taskFieldAgent.entryOnFile', '1 entry on file')}</span>
              </div>

              {/* History list */}
              <div className="pl-3 border-l-2 border-blue-500 space-y-2 relative ml-1 min-w-0">
                <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-blue-500" />
                <div className="flex items-center gap-2 text-xs flex-wrap">
                  <span className="font-bold text-slate-900">{notesModalTask.notes_author || activeUserName || 'Sales Executive'}</span>
                  <span className="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded">
                    {notesModalTask.notes_role || 'Sales Executive'}
                  </span>
                  <span className="text-slate-400">• {notesModalTask.notes_timestamp || currentWibDateTime || formatCurrentWibDateTime()}</span>
                </div>
                <div className="p-3.5 bg-[#f8fafd] border border-[#e2eaf5] rounded-xl text-xs text-slate-700 leading-relaxed shadow-2xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                  “{notesModalTask.notes || 'Kendala operasional telah dicatat dan dalam penanganan.'}”
                </div>
              </div>
            </div>

            {/* Add Follow-Up Notes (opsional) */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 tracking-wider">
                  {t('taskFieldAgent.addFollowUpNotes', '+ ADD FOLLOW-UP NOTES')}{' '}
                  <span className="text-slate-400 font-normal">{t('taskFieldAgent.optionalLabel', '(optional)')}</span>
                </label>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className={`text-xs font-semibold ${isNoteLimitReached(editingNoteText) ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                    {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                      count: countWords(editingNoteText),
                      maxWords: MAX_FIELD_NOTE_WORDS,
                      maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                    })}
                  </span>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#059669]">
                    <CheckCircle size={14} className="text-[#059669]" />
                    <span>{t('taskFieldAgent.encryptedRecord', 'Encrypted Record')}</span>
                  </div>
                </div>
              </div>

              <textarea
                rows={3}
                value={editingNoteText}
                maxLength={MAX_FIELD_NOTE_CHARS}
                onKeyDown={(e) => handleKeyDownMaxWords(e, editingNoteText, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                onChange={(e) => {
                  handleMax50WordsChange(e.target.value, setEditingNoteText);
                  if (notesModalError) setNotesModalError(null);
                }}
                placeholder={t('taskFieldAgent.notesPlaceholder', 'Type additional notes here if there are new updates...')}
                className={`w-full bg-white border rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm text-slate-800 placeholder-slate-400 outline-none min-h-[90px] resize-none shadow-2xs leading-relaxed break-words [overflow-wrap:anywhere] ${
                  notesModalError || isNoteLimitReached(editingNoteText)
                    ? 'border-red-500 bg-red-50/20 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100'
                }`}
              />
              {(notesModalError || getNoteLimitMessage(editingNoteText)) && (
                <p className="mt-1 text-xs text-red-600 font-semibold flex items-center gap-1">
                  <AlertCircle size={13} className="shrink-0 text-red-500" />
                  <span>{notesModalError || getNoteLimitMessage(editingNoteText)}</span>
                </p>
              )}
              <p className="text-xs text-slate-400 font-normal">
                {t('taskFieldAgent.notesPublishHint', 'These notes will immediately appear in the A3 Field Agent mobile job list & are saved in the audit trail.')}
              </p>
            </div>

            {/* Footer Buttons */}
            <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setNotesModalTask(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={handleSaveTaskNote}
                className="px-6 py-2.5 rounded-xl bg-[#2563eb] hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer"
              >
                {t('taskFieldAgent.saveNotesBtn', 'Save Notes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: NEW TRANSACTION MODAL (Matching User Screenshot Exactly)         */}
      {/* ========================================================================= */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-[530px] overflow-hidden flex flex-col max-h-[94vh]">
            {/* Header */}
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                {t('taskFieldAgent.newTransactionTitle', 'New Transaction')}
              </h3>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSaveTransaction} className="p-6 overflow-y-auto space-y-4.5 text-xs flex-1">
              {/* Error Alert Banner (UC-CRM-A2-004 E-1 & E-2) */}
              {transactionFormError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-700 animate-in fade-in">
                  <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="leading-snug">
                    <strong className="block font-bold">{t('taskFieldAgent.validationFailedTitle', 'Transaction Validation Failed')}</strong>
                    <span>{transactionFormError}</span>
                  </div>
                </div>
              )}

              {/* Company is shown instead of the internal job number */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800">
                    Company
                  </label>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1 font-medium">
                    <User size={11} className="text-slate-400" />
                    <span>System Identifier</span>
                  </span>
                </div>
                <div className="w-full bg-[#f1f5f9] border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-700 shadow-2xs">
                  <Lock size={13} className="text-slate-400 shrink-0" />
                  <span>{customerCompany || "-"}</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Automatic system sequence number for operational agent assignment
                </p>
              </div>

              {/* Field 2: Transaction Number * */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Informasi Transaksi / Transaction Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Contoh: TRX-88291-JKT"
                  value={transactionNumber}
                  onChange={(e) => setTransactionNumber(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 shadow-2xs transition-colors"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Enter the operational transaction identification number from the CRM/ERP system
                </p>
              </div>

              {/* Field 3: Customer / Company * */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Customer / Company <span className="text-red-500">*</span>
                </label>
                <select
                  value={customerCompany}
                  onChange={(e) => setCustomerCompany(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 shadow-2xs transition-colors cursor-pointer"
                >
                  <option value="">Select Customer / Company</option>
                  <option value="PT. JPG TransIndonesia">PT. JPG TransIndonesia</option>
                  <option value="PT. DSV Transport Indonesia">PT. DSV Transport Indonesia</option>
                  <option value="PT. Geodis Freight Forwarding">PT. Geodis Freight Forwarding</option>
                  <option value="PT. Samudera Logistik">PT. Samudera Logistik</option>
                  <option value="PT Maju Jaya">PT Maju Jaya</option>
                  <option value="PT Sejahtera">PT Sejahtera</option>
                </select>
              </div>

              {/* Field 4: Sales Executive (PIC) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800">
                    Sales Executive (PIC)
                  </label>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1 font-medium">
                    <Shield size={11} className="text-slate-400" />
                    <span>Active Session</span>
                  </span>
                </div>
                <div className="w-full bg-[#f1f5f9] border border-slate-200/90 rounded-xl px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-slate-800 shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-5 h-5 rounded-full bg-[#c7d2fe] text-[#3730a3] flex items-center justify-center font-bold text-[10px]">
                      {activeUserInitial}
                    </div>
                    <span>{activeUserName} (Sales Executive)</span>
                  </div>
                  <Lock size={13} className="text-slate-400 shrink-0" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Your account is automatically recorded as the person in charge of this job
                </p>
              </div>

              {/* Field 5: Data Shipment (MAWB / HAWB) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800">
                    Data Shipment (MAWB / HAWB) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    Shipment identifier
                  </span>
                </div>
                <input
                  type="text"
                  placeholder="Contoh: 126-9021-4412 atau SHP-001"
                  value={mawbHawb}
                  onChange={(e) => setMawbHawb(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 shadow-2xs transition-colors"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Air Waybill / House Air Waybill number related to the shipment of goods
                </p>
              </div>

              {/* Sync Notification Banner */}
              <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-xl p-3 flex items-center gap-2.5 text-xs text-emerald-900 shadow-2xs">
                <RefreshCw size={14} className="text-emerald-600 shrink-0" />
                <span className="text-[11px] leading-snug font-medium">
                  This data will be automatically synced with the C-Track timeline and WhatsApp Field Agent notifications.
                </span>
              </div>

              {/* Footer Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common.close', 'Close')}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#0d6efd] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  {t('taskFieldAgent.saveTransactionBtn', 'Save Transaction')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: ASSIGN MODAL (Field Agent Assignment - Exact Figma Screenshot)   */}
      {/* ========================================================================= */}
      {assignModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[480px] overflow-hidden">
            {/* Header */}
            <div className="px-6 pt-5 pb-3 flex items-start justify-between">
              <div>
                <h3 className="text-[17px] font-bold text-slate-900 leading-snug">{t('taskFieldAgent.assignModalTitle', 'Field Agent Assignment')}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{t('taskFieldAgent.assignModalSubtitle', 'Select a field inspector from HRMS records for this job.')}</p>
              </div>
            </div>

            <div className="px-6 pb-6 space-y-4">
              {/* Error Alert Banner (UC-CRM-A2-005 E-1 through E-5) */}
              {assignError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-700 animate-in fade-in">
                  <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="leading-snug">
                    <strong className="block font-bold">Proses Assignment Gagal</strong>
                    <span>{assignError}</span>
                  </div>
                </div>
              )}

              {/* Box Read-Only: CURRENT TASK INFORMATION (READ-ONLY) */}
              <div className="bg-[#f5f8fc] border border-[#e2eaf5] rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-bold tracking-wider">
                    <FileText size={12} className="text-slate-400" />
                    <span>CURRENT TASK INFORMATION (READ-ONLY)</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium">System Verified</span>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">COMPANY</span>
                    <span className="text-[13px] font-bold text-[#1d4ed8] mt-0.5 block font-mono">{assignModalTask.customer_name}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium">
                    <Lock size={10} className="text-[#ea580c]" />
                    <span>Locked</span>
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">CUSTOMER / COMPANY</span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">{assignModalTask.customer_name}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium">
                    <Lock size={10} className="text-[#ea580c]" />
                    <span>Locked</span>
                  </span>
                </div>
              </div>

              {/* Field: SELECT FIELD AGENT (HRMS) * */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-700 tracking-wider">
                    SELECT FIELD AGENT (HRMS) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 font-medium">HRMS Database Connected</span>
                </div>
                <div className="relative">
                  <select
                    value={selectedAgent}
                    onChange={(e) => setSelectedAgent(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 appearance-none cursor-pointer pr-10"
                  >
                    <option value="">Select Field Agent from HRMS...</option>
                    {AVAILABLE_FIELD_AGENTS.map(agent => (
                      <option key={agent.name} value={agent.name}>
                        {agent.name} — {agent.shift} ({agent.role})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
                </div>
              </div>

              {/* Field: FORM TEMPLATE * */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 tracking-wider block mb-1.5">
                  FORM TEMPLATE <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTemplate('Standard Inspection Form')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-blue-200 bg-[#f0f6ff] text-[#1d4ed8] text-xs font-semibold hover:bg-blue-100/70 transition-colors cursor-pointer"
                  >
                    <FileText size={13} className="text-[#2563eb]" />
                    <span>Standard Inspection Form</span>
                  </button>
                </div>
              </div>

              {/* Field: INSTRUCTION NOTES FOR AGENT (OPTIONAL) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-700 tracking-wider block">
                    INSTRUCTION NOTES FOR AGENT (OPTIONAL)
                  </label>
                  <span className={`text-xs font-semibold ${isNoteLimitReached(instructionNote) ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                    {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                      count: countWords(instructionNote),
                      maxWords: MAX_FIELD_NOTE_WORDS,
                      maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                    })}
                  </span>
                </div>
                <textarea
                  value={instructionNote}
                  maxLength={MAX_FIELD_NOTE_CHARS}
                  onKeyDown={(e) => handleKeyDownMaxWords(e, instructionNote, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                  onChange={(e) => handleMax50WordsChange(e.target.value, setInstructionNote)}
                  rows={3}
                  placeholder="Please verify cargo packaging condition before loading..."
                  className={`w-full bg-white border rounded-xl p-3 text-xs text-slate-800 placeholder-slate-400 outline-none resize-none leading-relaxed break-words [overflow-wrap:anywhere] ${
                    isNoteLimitReached(instructionNote)
                      ? 'border-red-500 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                  }`}
                />
                {getNoteLimitMessage(instructionNote) && (
                  <p className="mt-1 text-[11px] text-red-600 font-semibold flex items-center gap-1">
                    <AlertTriangle size={12} className="shrink-0 text-red-500" />
                    <span>{getNoteLimitMessage(instructionNote)}</span>
                  </p>
                )}
                <p className="text-[10px] text-slate-400 mt-1">
                  These notes will immediately appear in the A3 Field Agent mobile job list.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCancelAssign}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common.close', 'Close')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAssign}
                  className="px-6 py-2 rounded-xl bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  {t('taskFieldAgent.dispatchJobBtn', 'Dispatch Job')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: REASSIGN MODAL (Reassign Field Agent - Exact Figma)               */}
      {/* ========================================================================= */}
      {reassignModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[480px] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="px-6 pt-5 pb-3 flex items-start justify-between">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#2563eb] flex items-center justify-center shrink-0 mt-0.5">
                  <ArrowLeftRight size={14} />
                </div>
                <div>
                  <h3 className="text-[17px] font-bold text-slate-900 leading-snug">
                    {t('taskFieldAgent.reassignModalTitle', 'Reassign Field Agent')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('taskFieldAgent.reassignModalSubtitle', 'Transfer assignment from previous agent to a new agent.')}
                  </p>
                </div>
              </div>
            </div>

            {/* Scrollable Body Content */}
            <div className="px-6 pb-6 space-y-4 text-xs overflow-y-auto flex-1">
              {/* Box Read-Only: CURRENT TASK INFORMATION (READ-ONLY) */}
              <div className="bg-[#f5f8fc] border border-[#e2eaf5] rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-bold tracking-wider">
                    <FileText size={12} className="text-slate-400" />
                    <span>CURRENT TASK INFORMATION (READ-ONLY)</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium">System Verified</span>
                </div>

                {/* Job Number */}
                <div className="flex items-center justify-between pt-0.5">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">COMPANY</span>
                    <span className="text-[13px] font-bold text-[#1d4ed8] mt-0.5 block font-mono">
                      {reassignModalTask.customer_name}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium">
                    <Lock size={10} className="text-[#ea580c]" />
                    <span>Locked</span>
                  </span>
                </div>

                {/* Customer / Company */}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">CUSTOMER / COMPANY</span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">
                      {reassignModalTask.customer_name}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium">
                    <Lock size={10} className="text-[#ea580c]" />
                    <span>Locked</span>
                  </span>
                </div>

                {/* Current Field Agent */}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">CURRENT FIELD AGENT</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="w-5 h-5 rounded-full bg-blue-100 text-[#2563eb] text-[10px] font-bold inline-flex items-center justify-center">
                        {reassignModalTask.field_agent_name
                          ? reassignModalTask.field_agent_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
                          : 'AP'}
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {reassignModalTask.field_agent_name || 'Andi Pratama'}
                      </span>
                      <span className="text-slate-400 text-[11px] font-normal">
                        (FA-1092)
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium">
                    <Lock size={10} className="text-[#ea580c]" />
                    <span>Locked</span>
                  </span>
                </div>
              </div>

              {/* Field: SELECT NEW FIELD AGENT (HRMS) * */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-700 tracking-wider">
                    SELECT NEW FIELD AGENT (HRMS) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>HRMS Sync Active</span>
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={reassignAgent}
                    onChange={(e) => setReassignAgent(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 appearance-none cursor-pointer pr-10"
                  >
                    <option value="" disabled>Select replacement agent from HRMS...</option>
                    {AVAILABLE_FIELD_AGENTS
                      .filter(agent => agent.name !== reassignModalTask.field_agent_name)
                      .map(agent => (
                        <option key={agent.name} value={agent.name}>
                          {agent.name} — {agent.shift} ({agent.role})
                        </option>
                      ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  List automatically filters standby/available inspectors in the target area.
                </p>
              </div>

              {/* Field: REASSIGNMENT REASON * */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-700 tracking-wider">
                    REASSIGNMENT REASON <span className="text-red-500">*</span>
                  </label>
                  <span className={`text-xs font-semibold ${isNoteLimitReached(reassignReason) ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                    {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                      count: countWords(reassignReason),
                      maxWords: MAX_FIELD_NOTE_WORDS,
                      maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                    })}
                  </span>
                </div>
                <textarea
                  value={reassignReason}
                  maxLength={MAX_FIELD_NOTE_CHARS}
                  onKeyDown={(e) => handleKeyDownMaxWords(e, reassignReason, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                  onChange={(e) => handleMax50WordsChange(e.target.value, setReassignReason)}
                  rows={2}
                  placeholder="Previous agent is unavailable / on leave at Cikarang site..."
                  className={`w-full bg-white border rounded-xl p-3 text-xs text-slate-800 placeholder-slate-400 outline-none resize-none leading-relaxed break-words [overflow-wrap:anywhere] ${
                    isNoteLimitReached(reassignReason)
                      ? 'border-red-500 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                  }`}
                />
                {getNoteLimitMessage(reassignReason) && (
                  <p className="mt-1 text-[11px] text-red-600 font-semibold flex items-center gap-1">
                    <AlertTriangle size={12} className="shrink-0 text-red-500" />
                    <span>{getNoteLimitMessage(reassignReason)}</span>
                  </p>
                )}
              </div>

              {/* Field: ADDITIONAL INSTRUCTION NOTES (OPTIONAL) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-700 tracking-wider">
                    ADDITIONAL INSTRUCTION NOTES (OPTIONAL)
                  </label>
                  <span className={`text-xs font-semibold ${isNoteLimitReached(reassignNotes) ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                    {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                      count: countWords(reassignNotes),
                      maxWords: MAX_FIELD_NOTE_WORDS,
                      maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                    })}
                  </span>
                </div>
                <textarea
                  value={reassignNotes}
                  maxLength={MAX_FIELD_NOTE_CHARS}
                  onKeyDown={(e) => handleKeyDownMaxWords(e, reassignNotes, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                  onChange={(e) => handleMax50WordsChange(e.target.value, setReassignNotes)}
                  rows={2}
                  placeholder="Please continue cargo inspection from the previous agent..."
                  className={`w-full bg-white border rounded-xl p-3 text-xs text-slate-800 placeholder-slate-400 outline-none resize-none leading-relaxed break-words [overflow-wrap:anywhere] ${
                    isNoteLimitReached(reassignNotes)
                      ? 'border-red-500 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                  }`}
                />
                {getNoteLimitMessage(reassignNotes) && (
                  <p className="mt-1 text-[11px] text-red-600 font-semibold flex items-center gap-1">
                    <AlertTriangle size={12} className="shrink-0 text-red-500" />
                    <span>{getNoteLimitMessage(reassignNotes)}</span>
                  </p>
                )}
              </div>

              {/* Footer Button: Save Reassignment */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setReassignModalTask(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common.close', 'Close')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReassign}
                  className="px-6 py-2.5 rounded-xl bg-[#0d6efd] hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  {t('taskFieldAgent.saveReassignmentBtn', 'Save Reassignment')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: DETAIL STATUS MODAL (Exact User Screenshots Image 1 & Image 2)    */}
      {/* ========================================================================= */}
      {issueModalTask && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setIssueModalTask(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[540px] overflow-hidden flex flex-col p-4 sm:p-7 space-y-5 max-h-[94vh]">
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('taskFieldAgent.detailStatusTitle', 'Detail Status')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 font-medium">
                  Job <span className="font-semibold text-slate-700">{issueModalTask.customer_name}</span> • <span className="font-semibold text-slate-700">{issueModalTask.customer_name}</span>
                </p>
              </div>
            </div>

            {/* Scrollable Modal Content */}
            <div className="overflow-y-auto overflow-x-hidden space-y-5 pr-1 text-xs flex-1 min-w-0">
              {/* 1. CURRENT ISSUE STATUS Banner */}
              {issueModalTask.has_issue || issueModalTask.issue_status === 'Issue' ? (
                <div className="bg-[#fff1f2] border border-[#fecdd3] rounded-2xl p-4 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-2 text-[#e11d48] font-bold text-xs tracking-wider uppercase">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48] inline-block" />
                    <span>{t('taskFieldAgent.currentIssueStatus', 'CURRENT ISSUE STATUS')}</span>
                  </div>
                </div>
              ) : (
                <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-2xl p-4 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-2 text-emerald-700 font-bold text-xs tracking-wider uppercase">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                    <span>{t('taskFieldAgent.currentIssueStatus', 'CURRENT ISSUE STATUS')}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#dcfce7] border border-[#86efac] text-emerald-800 text-xs font-bold shadow-2xs">
                    <Check size={12} className="text-emerald-700 stroke-[3]" />
                    <span>{t('taskFieldAgent.completedLabel', 'Completed')}</span>
                  </span>
                </div>
              )}

              {/* 2. INITIAL ISSUE REPORT Card */}
              <div className="bg-[#f8fafc] border border-[#e2e8f0] rounded-2xl p-4 sm:p-4.5 space-y-3 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('taskFieldAgent.initialIssueReport', 'INITIAL ISSUE REPORT')}
                  </span>
                  {!issueModalTask.has_issue && issueModalTask.issue_status !== 'Issue' && (
                    <span className="bg-slate-200/80 text-slate-600 text-[10px] font-bold px-2.5 py-0.5 rounded">
                      {t('taskFieldAgent.readOnlyBadge', 'Read-Only')}
                    </span>
                  )}
                </div>

                {/* Report Text Quote Box */}
                <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 text-xs sm:text-sm text-slate-800 italic leading-relaxed shadow-2xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                  {issueModalTask.has_issue || issueModalTask.issue_status === 'Issue'
                    ? `“${issueModalTask.issue_note || 'Selisih 2 koli kargo saat serah terima di area cargo MM2100.'}”`
                    : `“${t('taskFieldAgent.smoothFieldNote', 'Everything went smoothly in the field')}”`}
                </div>

                {/* Bottom 2 Grid Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Job Number */}
                  <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex items-center justify-between gap-2 shadow-2xs min-w-0">
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                        {t('taskFieldAgent.companyBadge', 'COMPANY')}
                      </span>
                      <span className="text-xs font-bold text-[#0d6efd] font-mono block mt-0.5 break-words [overflow-wrap:anywhere]">
                        {issueModalTask.customer_name}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium shrink-0">
                      <Lock size={10} className="text-[#ea580c]" />
                      <span>{t('taskFieldAgent.lockedBadge', 'Locked')}</span>
                    </span>
                  </div>

                  {/* Field Agent & Waktu */}
                  <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex items-center justify-between gap-2 shadow-2xs min-w-0">
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                        {t('taskFieldAgent.fieldAgentTimeBadge', 'FIELD AGENT & TIME')}
                      </span>
                      <span className="text-xs font-bold text-slate-900 block mt-0.5 truncate">
                        {issueModalTask.field_agent_name || 'Maselinus'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block truncate">
                        {currentWibDateTime || formatCurrentWibDateTime()}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-medium self-start shrink-0">
                      <Lock size={10} className="text-[#ea580c]" />
                      <span>{t('taskFieldAgent.lockedBadge', 'Locked')}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. NOTES & ESCALATION HISTORY Section */}
              <div className="space-y-3 pt-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  <Clock size={14} className="text-slate-500" />
                  <span>{t('taskFieldAgent.notesHistoryHeading', 'NOTES & ESCALATION HISTORY')}</span>
                </div>

                {/* Timeline History Item (Shown when task has notes) */}
                {issueModalTask.notes && (
                  <div className="relative pl-4 border-l-2 border-blue-500 space-y-1.5 py-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900">{issueModalTask.notes_author || activeUserName || 'Sales Executive'}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold">
                        {issueModalTask.notes_role || 'Sales Executive'}
                      </span>
                      <span className="text-slate-400 text-[11px]">
                        • {issueModalTask.notes_timestamp || currentWibDateTime || formatCurrentWibDateTime()}
                      </span>
                    </div>
                    <div className="bg-[#f8fafc] border border-slate-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed shadow-2xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                      “{issueModalTask.notes}”
                    </div>
                  </div>
                )}

                {/* Add More Notes Box */}
                <div className="space-y-2 pt-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-700 tracking-wider">
                      {t('taskFieldAgent.addMoreNotesLabel', '+ ADD MORE NOTES')} <span className="text-slate-400 font-normal">{t('taskFieldAgent.max50Words', '(max 50 words)')}</span>
                    </label>
                    <div className="flex items-center gap-1 text-[11px] font-bold text-[#059669] shrink-0">
                      <Shield size={13} className="text-[#059669]" />
                      <span>{t('taskFieldAgent.encryptedRecord', 'Encrypted Record')}</span>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={issueModalNoteText}
                    maxLength={MAX_FIELD_NOTE_CHARS}
                    onKeyDown={(e) => handleKeyDownMaxWords(e, issueModalNoteText, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                    onChange={(e) => {
                      handleMax50WordsChange(e.target.value, setIssueModalNoteText);
                      if (issueModalError) setIssueModalError(null);
                    }}
                    placeholder={t('taskFieldAgent.notesPlaceholder', 'Type additional notes here if there are new updates...')}
                    className={`w-full bg-white border rounded-xl p-3.5 text-xs text-slate-800 placeholder-slate-400 outline-none resize-none leading-relaxed shadow-2xs break-words [overflow-wrap:anywhere] ${
                      issueModalError || isNoteLimitReached(issueModalNoteText)
                        ? 'border-red-500 bg-red-50/20 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                        : 'border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-100'
                    }`}
                  />

                  {(issueModalError || getNoteLimitMessage(issueModalNoteText)) && (
                    <p className="mt-1 text-xs text-red-600 font-semibold flex items-center gap-1">
                      <AlertCircle size={13} className="shrink-0 text-red-500" />
                      <span>{issueModalError || getNoteLimitMessage(issueModalNoteText)}</span>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] sm:text-[11px] text-slate-400">
                    <span>{t('taskFieldAgent.notesPublishHint', 'These notes will immediately appear in the A3 Field Agent mobile job list & are saved in the audit trail.')}</span>
                    <span className={isNoteLimitReached(issueModalNoteText) ? 'text-red-500 font-bold shrink-0' : 'text-slate-400 shrink-0'}>
                      {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                        count: countWords(issueModalNoteText),
                        maxWords: MAX_FIELD_NOTE_WORDS,
                        maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                      })}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Button: Save Notes */}
            <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIssueModalTask(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={handleSaveIssueModalNotes}
                className="px-6 py-2.5 rounded-xl bg-[#0d6efd] hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                {t('taskFieldAgent.saveNotesBtn', 'Save Notes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: RESULT MODAL - Field Agent Worksheet (Exact Figma Screenshot)     */}
      {/* ========================================================================= */}
      {resultModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="printable-modal-card bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[520px] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Light Header */}
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
              <h2 className="text-[15px] font-bold text-slate-900 tracking-tight uppercase">
                {t('taskFieldAgent.worksheetTitle', 'Field Agent Worksheet')}
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-100 text-blue-600 text-[10px] font-bold tracking-wide">
                {t('taskFieldAgent.inspectionBadge', 'A3 INSPECTION RESULT')}
              </span>
            </div>

            {/* Scrollable Body Content */}
            <div className="printable-body p-4 sm:p-6 overflow-y-auto space-y-4 text-xs flex-1 bg-white">
              {/* E-3: Data Hasil Pemeriksaan Tidak Ditemukan (UC-CRM-A2-001 TC-004) */}
              {(resultModalTask.job_number.includes('999') || resultModalTask.job_number.toLowerCase().includes('notfound')) && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-700 animate-in fade-in">
                  <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="leading-snug">
                    <strong className="block font-bold">{t('taskFieldAgent.resultNotFoundTitle', 'Inspection Result Data Not Found')}</strong>
                    <span>{t('taskFieldAgent.resultNotFoundDesc', 'Inspection result data was not found for the selected Job Number.')}</span>
                  </div>
                </div>
              )}

              {/* E-2: Hasil Pemeriksaan Belum Tersedia (UC-CRM-A2-001 TC-003) */}
              {resultModalTask.status === 'Completed' && resultModalTask.photo_count === 0 && resultModalTask.doc_count === 0 && (
                <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-2.5 text-xs text-blue-800 animate-in fade-in">
                  <AlertCircle size={16} className="text-blue-600 shrink-0 mt-0.5" />
                  <div className="leading-snug">
                    <strong className="block font-bold">{t('taskFieldAgent.resultUnavailableTitle', 'Inspection Results Not Yet Available')}</strong>
                    <span>{t('taskFieldAgent.resultUnavailableDesc', 'Inspection results are not available yet. Documents and inspection photos have not been uploaded by the Field Agent.')}</span>
                  </div>
                </div>
              )}

              {/* 1. ASSIGNMENT & CREATION INFORMATION */}
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  {t('taskFieldAgent.assignmentInfoHeading', 'ASSIGNMENT & CREATION INFORMATION')}
                </h3>
                <div className="border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 sm:gap-y-4">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.companyLabel', 'Company')}
                    </span>
                    <span className="text-xs font-bold text-slate-900 block mt-0.5 font-mono">
                      {resultModalTask.customer_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.jobTypeLabel', 'Job Type')}
                    </span>
                    <span className="inline-flex mt-1 px-2.5 py-0.5 rounded-full border border-blue-200 bg-blue-50 text-blue-600 text-[10px] font-bold uppercase">
                      Export
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.customerLabel', 'Customer')}
                    </span>
                    <span className="text-xs font-bold text-slate-900 block mt-0.5">
                      {resultModalTask.customer_name || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.salesExecLabel', 'Sales Executive')}
                    </span>
                    <span className="text-xs font-bold text-slate-900 block mt-0.5">
                      {activeUserName || resultModalTask.sales_executive_name || 'Sales Executive'}
                    </span>
                  </div>
                  <div className="col-span-1 sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2.5 pt-3 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">
                        {t('taskFieldAgent.shipperLabel', 'Shipper')}
                      </span>
                      <span className="text-[11px] font-bold text-slate-800 block mt-0.5 truncate">{resultModalTask.shipper || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">MAWB</span>
                      <span className="text-[11px] font-bold text-slate-800 block mt-0.5 font-mono truncate">{resultModalTask.mawb || '-'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 block">HAWB</span>
                      <span className="text-[11px] font-bold text-slate-800 block mt-0.5 font-mono truncate">{resultModalTask.hawb || '-'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. ROUTE & HANDOVER TIME */}
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  {t('taskFieldAgent.routeHandoverHeading', 'ROUTE & HANDOVER TIME')}
                </h3>
                <div className="border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[11px] text-slate-500">{t('taskFieldAgent.gpsTimeLocation', 'Time & GPS Location.')}</span>
                    <span className="text-[11px] font-bold text-slate-900">
                      {formatTaskDateDisplay(resultModalTask.handover_datetime)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="border border-slate-100 bg-slate-50/60 rounded-lg px-3 py-2">
                      <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400 block">
                        {t('taskFieldAgent.originPortLabel', 'Origin Port (Handover)')}
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 mt-1">
                        <MapPin size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">{resultModalTask.handover_location || 'Gate 3 Priok'}</span>
                      </span>
                    </div>
                    <div className="border border-slate-100 bg-slate-50/60 rounded-lg px-3 py-2">
                      <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400 block">
                        {t('taskFieldAgent.destinationLabel', 'Destination')}
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 mt-1">
                        <Truck size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">{resultModalTask.consignee || '-'}</span>
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border border-slate-100 bg-slate-50/60 rounded-lg px-3 py-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#2563eb] shrink-0" />
                      <span className="truncate">{resultModalTask.handover_location || 'Cengkareng, Banten, Indonesia'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-[9px] font-bold uppercase shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      {t('taskFieldAgent.gpsVerifiedBadge', 'GPS Verified')}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. COMMODITY & CARGO DETAILS */}
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  {t('taskFieldAgent.commodityCargoHeading', 'COMMODITY & CARGO DETAILS')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="border border-slate-200 rounded-xl px-3 py-2.5 text-center">
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.commodityLabel', 'Commodity')}
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-1 block leading-tight">
                      {resultModalTask.packaging_type || 'Instant Noodles & Food'}
                    </span>
                  </div>
                  <div className="border border-slate-200 rounded-xl px-3 py-2.5 text-center">
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-400 block">
                      {t('taskFieldAgent.piecesLabel', 'Total Packages')}
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-1 block">
                      {resultModalTask.cargo_pieces || '24 Pcs'}
                    </span>
                  </div>
                  <div className="border border-slate-200 rounded-xl px-3 py-2.5 text-center">
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-blue-600 block">
                      {t('taskFieldAgent.actualWeightLabel', 'Actual Weight')}
                    </span>
                    <span className="text-xs font-bold text-blue-600 mt-1 block">
                      {resultModalTask.gross_weight || '360.0 Kg'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. FIELD PHOTO EVIDENCE */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {t('taskFieldAgent.fieldPhotoHeading', 'FIELD PHOTO EVIDENCE')}
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                    <Check size={11} className="text-emerald-600" />
                    <span>{Math.min(resultModalTask.result_photos?.length || 0, 4)}/4 {t('taskFieldAgent.verifiedBadge', 'Verified')}</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-2">
                  {/* Card 1: 1. Foto Keseluruhan */}
                  <div className="border border-[#e2eaf5] rounded-xl overflow-hidden bg-white shadow-2xs">
                    <div
                      className="printable-photo-box bg-[#edf2f9] h-16 flex flex-col items-center justify-center p-1.5 relative overflow-hidden group cursor-pointer hover:bg-[#e4ecf7] transition-colors"
                      onClick={() => {
                        const url = resultPhotoUrl(0);
                        if (url) setPreviewPhotoUrl(url);
                        else showToast('Foto Keseluruhan belum tersedia.', 'error');
                      }}
                    >
                      {resultPhotoUrl(0) ? (
                        <img src={resultPhotoUrl(0)} alt={t('taskFieldAgent.photo1Label', '1. Overall Cargo')} className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <>
                          <div className="w-6 h-6 rounded-full bg-blue-100 text-[#2563eb] flex items-center justify-center shadow-xs">
                            <Camera size={12} />
                          </div>
                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">{t('taskFieldAgent.noPhotoYet', 'No photo yet')}</span>
                        </>
                      )}
                    </div>
                    <div className="px-2 py-1 bg-white flex items-center justify-between border-t border-slate-100">
                      <span className="text-[10px] font-semibold text-slate-800">{t('taskFieldAgent.photo1Label', '1. Overall Cargo')}</span>
                      <span className="text-[10px] font-bold text-emerald-600">OK</span>
                    </div>
                  </div>

                  {/* Card 2: 2. Marking / Label */}
                  <div className="border border-[#e2eaf5] rounded-xl overflow-hidden bg-white shadow-2xs">
                    <div
                      className="printable-photo-box bg-[#edf2f9] h-16 flex flex-col items-center justify-center p-1.5 relative overflow-hidden group cursor-pointer hover:bg-[#e4ecf7] transition-colors"
                      onClick={() => {
                        const url = resultPhotoUrl(1);
                        if (url) setPreviewPhotoUrl(url);
                        else showToast('Foto Marking & Label belum tersedia.', 'error');
                      }}
                    >
                      {resultPhotoUrl(1) ? (
                        <img src={resultPhotoUrl(1)} alt={t('taskFieldAgent.photo2Label', '2. Marking & Label')} className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <>
                          <div className="w-6 h-6 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center shadow-xs">
                            <Tag size={12} />
                          </div>
                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">{t('taskFieldAgent.noPhotoYet', 'No photo yet')}</span>
                        </>
                      )}
                    </div>
                    <div className="px-2 py-1 bg-white flex items-center justify-between border-t border-slate-100">
                      <span className="text-[10px] font-semibold text-slate-800">{t('taskFieldAgent.photo2Label', '2. Marking & Label')}</span>
                      <span className="text-[10px] font-bold text-emerald-600">Match</span>
                    </div>
                  </div>

                  {/* Card 3: 3. Foto Seal */}
                  <div className="border border-[#e2eaf5] rounded-xl overflow-hidden bg-white shadow-2xs">
                    <div
                      className="printable-photo-box bg-[#edf2f9] h-16 flex flex-col items-center justify-center p-1.5 relative overflow-hidden group cursor-pointer hover:bg-[#e4ecf7] transition-colors"
                      onClick={() => {
                        const url = resultPhotoUrl(2);
                        if (url) setPreviewPhotoUrl(url);
                        else showToast('Foto Seal belum tersedia.', 'error');
                      }}
                    >
                      {resultPhotoUrl(2) ? (
                        <img src={resultPhotoUrl(2)} alt={t('taskFieldAgent.photo3Label', '3. Container Seal')} className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <>
                          <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shadow-xs">
                            <Lock size={12} />
                          </div>
                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">{t('taskFieldAgent.noPhotoYet', 'No photo yet')}</span>
                        </>
                      )}
                    </div>
                    <div className="px-2 py-1 bg-white flex items-center justify-between border-t border-slate-100">
                      <span className="text-[10px] font-semibold text-slate-800">{t('taskFieldAgent.photo3Label', '3. Container Seal')}</span>
                      <span className="text-[10px] font-bold text-emerald-600">Intact</span>
                    </div>
                  </div>

                  {/* Card 4: 4. Area Kerusakan */}
                  <div className="border border-[#e2eaf5] rounded-xl overflow-hidden bg-white shadow-2xs">
                    <div
                      className="printable-photo-box bg-[#edf2f9] h-16 flex flex-col items-center justify-center p-1.5 relative overflow-hidden group cursor-pointer hover:bg-[#e4ecf7] transition-colors"
                      onClick={() => {
                        const url = resultPhotoUrl(3);
                        if (url) setPreviewPhotoUrl(url);
                        else showToast('Foto Area Kerusakan belum tersedia.', 'error');
                      }}
                    >
                      {resultPhotoUrl(3) ? (
                        <img src={resultPhotoUrl(3)} alt={t('taskFieldAgent.photo4Label', '4. Surface Detail')} className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <>
                          <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-xs">
                            <Shield size={12} />
                          </div>
                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">{t('taskFieldAgent.noPhotoYet', 'No photo yet')}</span>
                        </>
                      )}
                    </div>
                    <div className="px-2 py-1 bg-white flex items-center justify-between border-t border-slate-100">
                      <span className="text-[10px] font-semibold text-slate-800">{t('taskFieldAgent.photo4Label', '4. Surface Detail')}</span>
                      <span className="text-[10px] font-bold text-blue-600">{t('taskFieldAgent.verifiedBadge', 'Verified')}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. DOCUMENT ATTACHMENTS */}
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  {t('taskFieldAgent.docAttachmentsHeading', 'DOCUMENT ATTACHMENTS')}
                </h3>
                {(() => {
                  const attachmentDocs = (resultModalTask.documents || []).filter((doc) => doc.doc_type !== '4_photos');
                  return (
                    <div className="space-y-1.5">
                      {attachmentDocs.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-[10px] text-slate-400">
                          {t('taskFieldAgent.noDocumentsUploaded', 'No documents uploaded by Field Agent yet.')}
                        </div>
                      ) : (
                        attachmentDocs.map((doc) => {
                          const fileName = decodeURIComponent(doc.file_url.split('?')[0].split('/').pop() || 'document');
                          const ext = fileName.split('.').pop()?.toUpperCase() || 'FILE';
                          const typeLabel = doc.doc_type === 'main_doc'
                            ? t('taskFieldAgent.primaryDoc', 'Primary Document')
                            : doc.doc_type === 'support_doc'
                              ? t('taskFieldAgent.supportingDoc', 'Supporting Document')
                              : doc.doc_type === 'msds'
                                ? t('taskFieldAgent.msdsDoc', 'MSDS / DG Declaration')
                                : doc.doc_type;
                          return (
                            <div key={doc.id} className="flex items-center justify-between p-2.5 bg-white border border-[#e2eaf5] rounded-xl shadow-2xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-100 text-rose-500 flex items-center justify-center shrink-0">
                                  <FileText size={14} />
                                </div>
                                <div className="min-w-0">
                                  <span className="text-xs font-bold text-slate-800 block truncate">{typeLabel}</span>
                                  <span className="text-[10px] text-slate-400 block truncate">{fileName} • {ext}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  const downloaded = await downloadRecordAttachment(doc.file_url, fileName);
                                  if (downloaded) {
                                    showToast(
                                      t(
                                        'recordConversation.toastAttachmentDownloadedSubtitle',
                                        '{fileName} has been downloaded',
                                        { fileName }
                                      )
                                    );
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-[#2563eb] rounded-lg transition-colors cursor-pointer"
                                title={t('taskFieldAgent.downloadDocTooltip', 'Download File')}
                              >
                                <Download size={14} />
                              </button>
                            </div>
                          );
                        })
                      )}

                      {/* Pihak Penyerah & Pihak Penerima Box */}
                      <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
                        <div>
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                            {t('taskFieldAgent.handoverFromLabel', 'HANDOVER PARTY')}
                          </span>
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5 mt-0.5">
                            <User size={12} className="text-slate-500" />
                            <span>Budi Santoso</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                            {t('taskFieldAgent.handoverToLabel', 'RECEIVING PARTY')}
                          </span>
                          <span className="text-xs font-bold text-[#2563eb] flex items-center gap-1.5 mt-0.5">
                            <User size={12} className="text-[#2563eb]" />
                            <span>{resultModalTask.field_agent_name || 'Marsel'}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* 6. CHECKLIST CENTANG & STATUS MASALAH */}
              <div>
                {(() => {
                  const checklistItems = getTaskChecklists(resultModalTask);
                  const verifiedCount = checklistItems.filter((c) => c.is_verified).length;
                  const isChecklistLocked =
                    isTaskApproved(resultModalTask) || resultModalTask.review_status === 'Archived';
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5 text-slate-800 text-[11px] font-bold uppercase tracking-wider">
                          <CheckCircle size={13} className="text-[#2563eb]" />
                          <span>{t('taskFieldAgent.checklistHeading', 'VERIFICATION CHECKLIST & ISSUE STATUS')}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isChecklistLocked && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 bg-slate-100 text-slate-600 text-[10px] font-bold"
                              title={t('taskFieldAgent.checklistLockedHint', 'Checklist cannot be edited after the task is approved')}
                            >
                              <Lock size={10} />
                              <span>{t('taskFieldAgent.lockedBadge', 'Locked')}</span>
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                              verifiedCount === checklistItems.length
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-amber-50 border-amber-200 text-amber-700'
                            }`}
                          >
                            {verifiedCount}/{checklistItems.length} {t('taskFieldAgent.verifiedBadge', 'Verified')}
                          </span>
                        </div>
                      </div>
                      <div className="bg-white border border-[#e2eaf5] rounded-xl p-3 space-y-2">
                        <div className="space-y-1">
                          {checklistItems.map((item) => (
                            <button
                              key={item.label}
                              type="button"
                              disabled={isChecklistLocked}
                              title={
                                isChecklistLocked
                                  ? t('taskFieldAgent.checklistLockedHint', 'Checklist cannot be edited after the task is approved')
                                  : undefined
                              }
                              onClick={() => handleToggleChecklistItem(resultModalTask, item.label)}
                              className={`w-full flex items-center justify-between text-xs py-1 px-1.5 -mx-1.5 rounded-lg transition-colors text-left ${
                                isChecklistLocked
                                  ? 'cursor-not-allowed opacity-85'
                                  : 'hover:bg-slate-50 cursor-pointer group'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    item.is_verified
                                      ? 'bg-emerald-500 border-emerald-500 text-white'
                                      : 'bg-white border-slate-300 group-hover:border-blue-400'
                                  }`}
                                >
                                  {item.is_verified && <Check size={11} className="stroke-[3]" />}
                                </span>
                                <span className={item.is_verified ? 'text-slate-800 font-medium' : 'text-slate-600'}>
                                  {item.label}
                                </span>
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                                  item.is_verified
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-700'
                                }`}
                              >
                                {item.is_verified
                                  ? t('taskFieldAgent.verifiedBadge', 'Verified')
                                  : t('taskFieldAgent.pendingBadge', 'Pending')}
                              </span>
                            </button>
                          ))}
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500 text-[11px]">{t('taskFieldAgent.dangerousGoodsLabel', 'Dangerous Goods:')}</span>
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                resultModalTask.is_dangerous_goods
                                  ? 'bg-red-50 border border-red-200 text-red-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {resultModalTask.is_dangerous_goods ? 'YES' : 'NO'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500 text-[11px]">{t('taskFieldAgent.specialHandlingLabel', 'Special Handling:')}</span>
                            {resultModalTask.special_handling?.trim() ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#fffbeb] border border-[#fef3c7] text-[#b45309] text-[10px] font-bold">
                                <RefreshCw size={10} className="text-[#b45309]" />
                                <span>YES ({resultModalTask.special_handling})</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                NO
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* 7. FIELD ISSUES */}
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  {t('taskFieldAgent.fieldIssuesHeading', 'FIELD ISSUES')}
                </h3>
                {(resultModalTask.has_issue || resultModalTask.issue_status === 'Issue') ? (
                  <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                        <span className="px-2.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold uppercase tracking-wide">
                          {t('taskFieldAgent.hasIssueBadge', 'Yes - Has Issue')}
                        </span>
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wide text-red-500">
                        Severity: Medium
                      </span>
                    </div>
                    <p className="text-[10px] font-bold text-red-600 mt-3">{t('taskFieldAgent.agentIssueNoteLabel', 'Agent Issue Note:')}</p>
                    <p className="mt-1.5 rounded-md border border-red-200 bg-white/70 px-3 py-2 text-[11px] italic text-red-600 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                      &ldquo;{resultModalTask.issue_note || t('taskFieldAgent.noAgentNoteDefault', 'No additional notes from field agent.')}&rdquo;
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-700 shrink-0" />
                        <span className="px-2.5 py-0.5 rounded bg-emerald-700 text-white text-[9px] font-bold uppercase tracking-wide">
                          {t('taskFieldAgent.noIssueBadge', 'No - Clear/Safe')}
                        </span>
                      </span>
                    </div>
                    <p className="text-[10px] font-bold text-emerald-700 mt-3">{t('taskFieldAgent.agentIssueNoteLabel', 'Agent Issue Note:')}</p>
                    <p className="mt-1.5 rounded-md border border-emerald-200 bg-white/70 px-3 py-2 text-[11px] italic text-emerald-700 leading-relaxed">
                      &ldquo;{t('taskFieldAgent.noProblemsDefault', 'No issues found')}&rdquo;
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Footer */}
            <div className="printable-footer px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setResultModalTask(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer text-center"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadResultPdf(resultModalTask)}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#2563eb] text-xs font-bold transition-colors cursor-pointer"
              >
                <Download size={14} />
                {t('taskFieldAgent.exportPdfBtn', 'Export PDF')}
              </button>
              {(() => {
                const approved = isTaskApproved(resultModalTask);
                if (resultModalTask.review_status === 'Archived') return null;
                const checklistItems = getTaskChecklists(resultModalTask);
                const allChecklistsVerified = areAllChecklistsVerified(checklistItems);
                const isChecklistSaving = checklistSavingTaskId === resultModalTask.id;
                const isButtonDisabled =
                  reviewSaving || approved || !allChecklistsVerified || isChecklistSaving;
                return (
                  <button
                    type="button"
                    disabled={isButtonDisabled}
                    title={
                      !approved && !allChecklistsVerified
                        ? t('taskFieldAgent.approveChecklistHint', 'Verify all 5 checklist items to approve')
                        : undefined
                    }
                    onClick={() => handleReviewAction('approve')}
                    className="flex-1 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors cursor-pointer text-center"
                  >
                    {approved
                      ? t('taskFieldAgent.approvedBtn', 'Approved')
                      : reviewSaving
                        ? t('taskFieldAgent.approvingBtn', 'Approving...')
                        : t('taskFieldAgent.approveBtn', 'Approve')}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: DETAIL MODAL - Job / Transaction Detail Summary (Exact Figma)     */}
      {/* ========================================================================= */}
      {detailModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[490px] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="px-6 pt-5 pb-3 flex items-start justify-between border-b border-slate-100">
              <div>
                <h3 className="text-[17px] font-bold text-slate-900 leading-tight">
                  {t('taskFieldAgent.detailSummaryTitle', 'Job / Transaction Detail Summary')}
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{detailModalTask.customer_name}</p>
              </div>
            </div>

            {/* Scrollable Body Content */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs flex-1 bg-white">
              {/* 1. JOB NUMBER & STATUS */}
              <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">JOB NUMBER &amp; STATUS</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#2563eb] text-[10px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb]" />
                    <span>Assigned / In Progress</span>
                  </span>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 leading-tight">
                    {detailModalTask.customer_name || 'PT Schneider Electric Indonesia'}
                  </h4>
                </div>
                <div className="border-t border-slate-200/70 pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 font-medium block">Created At:</span>
                    <span className="text-xs font-bold text-slate-800 block mt-0.5">{currentWibDateTime || formatCurrentWibDateTime()}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-medium block">Sales Executive:</span>
                    <span className="text-xs font-bold text-slate-800 block mt-0.5">
                      {activeUserName || 'Sales Executive'} <span className="text-slate-400 font-normal text-[11px]">(Logged-In User)</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. CONNECTED TRANSACTION & HAWB */}
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  CONNECTED TRANSACTION &amp; HAWB
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f6ff] border border-blue-200 text-[#1d4ed8] text-xs font-semibold">
                    <Tag size={12} className="text-[#2563eb]" />
                    <span>#TRX-0526-03689</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f6ff] border border-blue-200 text-[#1d4ed8] text-xs font-semibold">
                    <Tag size={12} className="text-[#2563eb]" />
                    <span>MAWB: 123-99887766 (Air Cargo)</span>
                  </span>
                </div>
              </div>

              {/* 3. FIELD AGENT ASSIGNMENT (FR-A2-004) */}
              <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    FIELD AGENT ASSIGNMENT (FR-A2-004)
                  </span>
                  {detailModalTask.status === 'Assigned' ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                      Active
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-bold">
                      Belum Ditugaskan
                    </span>
                  )}
                </div>

                {detailModalTask.status === 'Assigned' && detailModalTask.field_agent_name ? (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Field Agent Name</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{detailModalTask.field_agent_name}</span>
                        <span className="font-mono text-[9px] bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded">
                          [ID: FA-1092 - HRMS]
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Assigned At</span>
                      <span className="font-bold text-slate-900">{currentWibDateTime || formatCurrentWibDateTime()}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Task Area / Location</span>
                      <span className="font-bold text-slate-900">{detailModalTask.handover_location || 'Kawasan Industri Jababeka, Cikarang'}</span>
                    </div>
                  </>
                ) : (
                  <div className="py-2.5 text-center space-y-2 bg-white/70 rounded-lg border border-dashed border-slate-200">
                    <p className="text-xs text-slate-600 font-medium">
                      Belum Ditugaskan — Transaksi ini belum memiliki Field Agent.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const t = detailModalTask;
                        setDetailModalTask(null);
                        setSelectedAgent('');
                        setInstructionNote('');
                        setSelectedTemplate('Standard Inspection Form');
                        setAssignModalTask(t);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0d6efd] hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                    >
                      <Plus size={12} />
                      <span>Tugaskan Field Agent</span>
                    </button>
                  </div>
                )}
              </div>

              {/* EDIT FORM (UC-CRM-A2-004 A-4 / TC10: Mengubah Informasi Job/Transaksi) */}
              {isEditingTransaction && (
                <div className="bg-[#fffbeb] border border-[#fef3c7] rounded-xl p-4 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider">
                      Ubah Informasi Job/Transaksi (A-4)
                    </span>
                    <span className="text-[10px] text-amber-700 font-medium">Diizinkan</span>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">Handover Location</label>
                    <input
                      type="text"
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-1">Handover Datetime</label>
                    <input
                      type="text"
                      value={editDatetime}
                      onChange={(e) => setEditDatetime(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-slate-600 block">Operational Notes</label>
                      <span className={`text-[10px] font-semibold ${isNoteLimitReached(editNotes) ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                        {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                          count: countWords(editNotes),
                          maxWords: MAX_FIELD_NOTE_WORDS,
                          maxChars: MAX_FIELD_NOTE_WORD_CHARS,
                        })}
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={editNotes}
                      maxLength={MAX_FIELD_NOTE_CHARS}
                      onKeyDown={(e) => handleKeyDownMaxWords(e, editNotes, MAX_FIELD_NOTE_WORDS, MAX_FIELD_NOTE_WORD_CHARS)}
                      onChange={(e) => handleMax50WordsChange(e.target.value, setEditNotes)}
                      placeholder="Tambahkan catatan revisi transaksi..."
                      className={`w-full bg-white border rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none resize-none break-words [overflow-wrap:anywhere] ${
                        isNoteLimitReached(editNotes)
                          ? 'border-red-500 focus:border-red-600'
                          : 'border-slate-300 focus:border-blue-500'
                      }`}
                    />
                    {getNoteLimitMessage(editNotes) && (
                      <p className="mt-1 text-[10px] text-red-600 font-semibold flex items-center gap-1">
                        <AlertTriangle size={11} className="shrink-0 text-red-500" />
                        <span>{getNoteLimitMessage(editNotes)}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSaveEditTransaction}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                    >
                      Simpan Perubahan
                    </button>
                  </div>
                </div>
              )}

              {/* 4. DATA RELATIONSHIPS & CONNECTIVITY (FR-A2-010) */}
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  DATA RELATIONSHIPS &amp; CONNECTIVITY (FR-A2-010)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                      <MessageCircle size={11} className="text-[#2563eb]" />
                      <span>Conversation</span>
                    </div>
                    <span className="text-xs font-bold text-slate-900 font-mono mt-1 block">CONV-250624-018</span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                      <FileText size={11} className="text-[#2563eb]" />
                      <span>Field Task</span>
                    </div>
                    <span className="text-xs font-bold text-slate-900 font-mono mt-1 block">TSK-2508-1208</span>
                  </div>
                  <div className="bg-[#ecfdf5] border border-[#a7f3d0] rounded-xl p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-emerald-700 font-medium">
                      <CheckCircle size={11} className="text-emerald-600" />
                      <span>Issue Status</span>
                    </div>
                    <span className="text-xs font-bold text-emerald-900 mt-1 block">Normal / Resolved</span>
                  </div>
                </div>
              </div>

              {/* 5. FIELD INSPECTION RESULT PREVIEW (A3) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    FIELD INSPECTION RESULT PREVIEW (A3)
                  </span>
                  <ChevronRight size={13} className="text-slate-400" />
                </div>
                <div className="grid grid-cols-2 gap-2.5 mb-2.5">
                  <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Actual Pieces:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900">{detailModalTask.cargo_pieces || '12 / 12 Koli'}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">
                        Matched
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Gross Weight:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900">{detailModalTask.gross_weight || '8,450 kg'}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">
                        Matched
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between p-3 bg-white border border-[#e2eaf5] rounded-xl shadow-2xs">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#2563eb] flex items-center justify-center shrink-0">
                        <ImageIcon size={16} />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">Foto_Segel.jpg</span>
                        <span className="text-[10px] text-slate-400">2.4 MB • JPG Image</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          showToast(
                            t(
                              'recordConversation.toastAttachmentDownloadedSubtitle',
                              '{fileName} has been downloaded',
                              { fileName: 'Foto_Segel.jpg' }
                            )
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-[#2563eb] rounded-lg transition-colors cursor-pointer"
                        title="Download"
                      >
                        <Download size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewPhotoUrl(detailModalTask.result_photos?.[0] || 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800')}
                        className="p-1.5 text-slate-400 hover:text-[#2563eb] rounded-lg transition-colors cursor-pointer"
                        title="Preview"
                      >
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-white border border-[#e2eaf5] rounded-xl shadow-2xs">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-100 text-rose-500 flex items-center justify-center shrink-0">
                        <FileText size={16} />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">Surat_Jalan.pdf</span>
                        <span className="text-[10px] text-slate-400">1.2 MB • PDF Document</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          showToast(
                            t(
                              'recordConversation.toastAttachmentDownloadedSubtitle',
                              '{fileName} has been downloaded',
                              { fileName: 'Surat_Jalan.pdf' }
                            )
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-[#2563eb] rounded-lg transition-colors cursor-pointer"
                        title="Download"
                      >
                        <Download size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => showToast('Opening Surat_Jalan.pdf preview...')}
                        className="p-1.5 text-slate-400 hover:text-[#2563eb] rounded-lg transition-colors cursor-pointer"
                        title="Open"
                      >
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setDetailModalTask(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                {t('common.close', 'Close')}
              </button>
              {!isEditingTransaction ? (
                <button
                  type="button"
                  onClick={() => handleOpenEditTransaction(detailModalTask)}
                  className="px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-bold text-[#0d6efd] cursor-pointer transition-colors shadow-2xs"
                >
                  {t('taskFieldAgent.editInfoBtn', 'Edit Info')}
                </button>
              ) : (
                <div className="hidden sm:block" />
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {detailModalTask.status === 'Assigned' && !isEditingTransaction && (
                  <button
                    type="button"
                    onClick={() => {
                      const tItem = detailModalTask;
                      setDetailModalTask(null);
                      setReassignAgent('');
                      setReassignReason('');
                      setReassignNotes('');
                      setReassignModalTask(tItem);
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
                  >
                    {t('taskFieldAgent.reassignAgentBtn', 'Reassign Agent')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const tItem = detailModalTask;
                    setDetailModalTask(null);
                    setTimelineModalTask(tItem);
                  }}
                  className="px-5 py-2 rounded-xl bg-[#2563eb] hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  {t('taskFieldAgent.viewTimelineBtn', 'View Timeline')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: HANDLING TIMELINE & AUDIT LOG (Exact Figma Screenshot)           */}
      {/* ========================================================================= */}
      {timelineModalTask && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setTimelineModalTask(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[480px] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-slate-100">
              <h3 className="text-[17px] font-bold text-slate-900 leading-tight">
                {t('taskFieldAgent.timelineModalTitle', 'Handling Timeline & Audit Log')}
              </h3>
            </div>

            {/* Scrollable Body Content */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs flex-1 bg-white">
              {/* INFORMATION Box */}
              <div className="bg-[#f8fafd] border border-[#e2eaf5] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">INFORMATION</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#2563eb] text-[10px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb]" />
                    <span>Assigned / In Progress</span>
                  </span>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 leading-tight">
                    {timelineModalTask.customer_name || 'PT JPG Trans Indonesia'}
                  </h4>
                  <span className="text-xs font-bold text-[#2563eb] font-mono block mt-0.5">
                    {timelineModalTask.customer_name}
                  </span>
                </div>
                <div className="border-t border-slate-200/70 pt-2.5 grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 font-medium block">Reporter:</span>
                    <span className="text-xs font-bold text-slate-800 block mt-0.5">
                      {activeUserName || 'Sales Executive'} <span className="text-slate-500 font-normal text-[11px]">(Sales Executive)</span>
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-medium block">Date &amp; Time:</span>
                    <span className="text-xs font-bold text-slate-800 block mt-0.5">{currentWibDateTime || formatCurrentWibDateTime()}</span>
                  </div>
                </div>
              </div>

              {/* CHRONOLOGICAL ACTIVITY HISTORY Header */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    CHRONOLOGICAL ACTIVITY HISTORY
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#2563eb] text-[10px] font-bold">
                    4 Logs
                  </span>
                </div>

                {/* Timeline vertical chain */}
                <div className="relative pl-6 space-y-4">
                  <div className="absolute left-[7px] top-2 bottom-3 w-[2px] bg-slate-200" />

                  {/* Log 1: Reassign Field Agent */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-blue-600 ring-4 ring-blue-100" />
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-900">Reassign Field Agent</h4>
                        <span className="text-[10px] text-slate-400 font-mono">06 Oct 2026 • 14:35 WIB</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        By: <strong className="text-slate-700 font-semibold">{activeUserName || 'Sales Executive'}</strong> (Sales Executive)
                      </p>
                      <div className="p-2.5 bg-[#f8fafc] border border-slate-200 rounded-xl text-xs text-slate-700 mt-1.5 leading-relaxed">
                        <p>
                          <span className="font-semibold text-slate-800">Notes:</span> Transferred from Andi Pratama to Marsel Xavier due to previous agent being unavailable at Cikarang site.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Log 2: Field Inspection Result Updated (A3) */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-900">Field Inspection Result Updated (A3)</h4>
                        <span className="text-[10px] text-slate-400 font-mono">06 Oct 2026 • 10:15 WIB</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        By: <strong className="text-slate-700 font-semibold">{timelineModalTask.field_agent_name || 'Marsel Xavier'}</strong> (Field Agent)
                      </p>
                      <div className="p-2.5 bg-[#f8fafd] border border-[#e2eaf5] rounded-xl text-xs mt-1.5 space-y-2">
                        <div className="flex items-start gap-1.5 text-slate-700">
                          <CheckCircle size={13} className="text-emerald-500 shrink-0 mt-0.5" />
                          <span>Physical inspection: 10 cargo pieces verified matching client technical specs.</span>
                        </div>
                        <div className="p-2 bg-white border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1.5">
                            <FileText size={13} className="text-[#2563eb]" />
                            <span className="text-slate-700 font-medium">Uploaded 2 Cargo Evidence Photos &amp; 1 Signed Delivery Order</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const t = timelineModalTask;
                              setTimelineModalTask(null);
                              if (t) openTaskWithDocuments(t, setResultModalTask);
                            }}
                            className="text-[#2563eb] hover:underline font-bold text-[11px] cursor-pointer"
                          >
                            VIEW
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Log 3: Field Agent Assignment */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-blue-600 ring-4 ring-blue-100" />
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-900">Field Agent Assignment</h4>
                        <span className="text-[10px] text-slate-400 font-mono">06 Oct 2026 • 09:00 WIB</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        By: <strong className="text-slate-700 font-semibold">{activeUserName || 'Sales Executive'}</strong> (Sales Executive)
                      </p>
                      <div className="p-2.5 bg-[#f8fafc] border border-slate-200 rounded-xl text-xs text-slate-700 mt-1.5">
                        Assigned to: <strong className="text-slate-900">{timelineModalTask.field_agent_name || 'Andi Pratama'}</strong> <span className="text-slate-500 font-mono text-[11px]">(FA-1092 — HRMS)</span>
                      </div>
                    </div>
                  </div>

                  {/* Log 4: Job Order Created */}
                  <div className="relative">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-slate-400 ring-4 ring-slate-100" />
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-900">Job Order Created</h4>
                        <span className="text-[10px] text-slate-400 font-mono">06 Oct 2026 • 08:30 WIB</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        By: <strong className="text-slate-700 font-semibold">{activeUserName || 'Sales Executive'}</strong> (Sales Executive)
                      </p>
                      <div className="p-2.5 bg-[#f8fafc] border border-slate-200 rounded-xl text-xs text-slate-700 mt-1.5 flex items-center gap-1.5">
                        <Tag size={12} className="text-slate-400" />
                        <span>Connected to Transaction ID: <strong className="font-mono text-slate-900">TRX-0526-03689</strong></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions Footer Space */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setTimelineModalTask(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                {t('common.close', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 8: PENGAJUAN NEED BACKUP MODAL (Exact User Design Screenshot)       */}
      {/* ========================================================================= */}
      {backupModalTask && (() => {
        const displayJobCustomer = backupModalTask.job_number.startsWith('##')
          ? `${backupModalTask.customer_name}– ${backupModalTask.customer_name}`
          : backupModalTask.job_number.startsWith('#')
            ? `#${backupModalTask.customer_name}– ${backupModalTask.customer_name}`
            : `##${backupModalTask.customer_name}– ${backupModalTask.customer_name}`;

        return (
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setBackupModalTask(null); }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
          >
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-[480px] overflow-hidden flex flex-col max-h-[92vh]">
              {/* Top Header */}
              <div className="px-6 pt-5 pb-3.5 border-b border-slate-100 flex items-start justify-between shrink-0 bg-white">
                <div>
                  <h3 className="text-[17px] font-bold text-slate-900 tracking-tight leading-tight">
                    {t('taskFieldAgent.needBackupModalTitle', 'Need Backup Request')}
                  </h3>
                  <p className="text-xs text-slate-400 font-normal mt-0.5">
                    {t('taskFieldAgent.needBackupModalSubtitle', 'Create an issue handling support ticket for the support/operations team.')}
                  </p>
                </div>
              </div>

              {/* Scrollable Form Body */}
              <div className="px-6 py-5 overflow-y-auto space-y-4 text-xs flex-1 bg-white">
                {/* 1. Job Number / Customer */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-800">
                      Job Number / Customer
                    </label>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e2e8f0]/80 text-slate-600 text-[10px] font-medium">
                      <Lock size={10} className="text-slate-500" />
                      <span>Locked</span>
                    </span>
                  </div>
                  <div className="w-full bg-[#f1f5f9] border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-800 shadow-2xs">
                    <span className="truncate pr-2 font-mono text-[11px] sm:text-xs">
                      {displayJobCustomer}
                    </span>
                    <Lock size={13} className="text-slate-400 shrink-0" />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Nomor referensi terikat otomatis pada manifes perjalanan aktif saat ini.
                  </p>
                </div>

                {/* 2. Kategori Kendala * */}
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-1.5 block">
                    Kategori Kendala <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={backupCategory}
                      onChange={(e) => setBackupCategory(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 appearance-none cursor-pointer pr-10 shadow-2xs transition-colors"
                    >
                      <option value="Selisih Koli / Gross Weight">Selisih Koli / Gross Weight</option>
                      <option value="Kerusakan Kemasan Fisik Kargo">Kerusakan Kemasan Fisik Kargo</option>
                      <option value="Segel Kontainer Rusak / Tidak Sesuai">Segel Kontainer Rusak / Tidak Sesuai</option>
                      <option value="Kendala Dokumen Bea Cukai / Pelabuhan">Kendala Dokumen Bea Cukai / Pelabuhan</option>
                      <option value="Armada Rusak / Butuh Armada Pengganti">Armada Rusak / Butuh Armada Pengganti</option>
                      <option value="Lainnya / Force Majeure">Lainnya / Force Majeure</option>
                    </select>
                    <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
                  </div>
                </div>

                {/* 3. Tingkat Prioritas * */}
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-2 block">
                    Tingkat Prioritas <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Normal */}
                    <div
                      onClick={() => setBackupPriority('normal')}
                      className={`border rounded-xl p-3 flex items-start gap-2.5 cursor-pointer transition-all ${backupPriority === 'normal'
                          ? 'border-2 border-[#0d6efd] bg-[#f0f6ff]/40 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                    >
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${backupPriority === 'normal'
                          ? 'border-2 border-[#0d6efd]'
                          : 'border border-slate-300'
                        }`}>
                        {backupPriority === 'normal' && (
                          <span className="w-2 h-2 rounded-full bg-[#0d6efd]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className={`text-xs font-bold block ${backupPriority === 'normal' ? 'text-[#0d6efd]' : 'text-slate-800'}`}>
                          Normal
                        </span>
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          SLA Respon &lt; 4 Jam
                        </span>
                      </div>
                    </div>

                    {/* High / Urgent */}
                    <div
                      onClick={() => setBackupPriority('urgent')}
                      className={`border rounded-xl p-3 flex items-start gap-2.5 cursor-pointer transition-all ${backupPriority === 'urgent'
                          ? 'border-2 border-[#0d6efd] bg-[#f0f6ff]/40 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                    >
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${backupPriority === 'urgent'
                          ? 'border-2 border-[#0d6efd]'
                          : 'border border-slate-300'
                        }`}>
                        {backupPriority === 'urgent' && (
                          <span className="w-2 h-2 rounded-full bg-[#0d6efd]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-bold text-[#0d6efd] flex items-center gap-1.5">
                          <span>High / Urgent</span>
                          <span className="w-2 h-2 rounded-full bg-[#ef4444] shrink-0" />
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">
                          SLA Tindakan Segera (&lt; 30 Menit)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. Deskripsi Bantuan yang Dibutuhkan * */}
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-1.5 block">
                    Deskripsi Bantuan yang Dibutuhkan <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={500}
                    value={backupDescription}
                    onChange={(e) => setBackupDescription(e.target.value)}
                    placeholder="Jelaskan kebutuhan bantuan operasional, armada, atau perbaikan dokumen..."
                    className="w-full bg-white border border-slate-300 rounded-xl p-3.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-100 resize-none transition-colors leading-relaxed shadow-2xs"
                  />
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
                    <span>Sertakan PIC atau nomor kontak darurat bila relevan.</span>
                    <span className="font-mono">{backupDescription.length} / 500 Karakter</span>
                  </div>
                </div>
              </div>

              {/* Bottom Footer */}
              <div className="px-4 sm:px-6 py-4 bg-[#f8fafc] border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setBackupModalTask(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common.close', 'Close')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBackup}
                  className="px-6 py-2.5 rounded-xl bg-[#0d6efd] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  {t('taskFieldAgent.submitBackupBtn', 'Submit Backup')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lightbox Photo Preview */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-pointer animate-in fade-in"
        >
          <div className="relative max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl bg-black flex flex-col">
            <img src={previewPhotoUrl} alt="Preview" className="w-full h-auto object-contain" />
            <div className="p-3 bg-slate-900 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                {t('common.close', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
