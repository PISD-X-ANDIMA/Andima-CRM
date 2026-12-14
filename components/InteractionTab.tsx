'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Search, ChevronDown, ChevronRight, Plus, Download, Video, MessageCircle,
  X, UploadCloud, FileText, Check, Loader2, Calendar,
  Eye, AlertCircle, Save, Trash2, HelpCircle,
  ShieldCheck, Lock as LockIcon, CheckCircle, XCircle
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { FigmaPagination } from '@/components/ui/FigmaPagination';
import { SuccessToast } from '@/components/ui/SuccessToast';
import { useLanguage } from '@/lib/i18n/LanguageContext';
import { downloadWorksheetPdf } from '@/lib/pdfWorksheetTemplate';
import {
  fetchApiCustomers,
  fetchApiConversations,
  createApiConversation,
  updateApiConversation,
  uploadApiFile,
} from '../backend/record_conversation/apiClient';
import {
  downloadRecordAttachment,
  fileNameFromUrl,
  fileTypeFromName,
} from '../backend/record_conversation/attachmentUtils';
import type {
  CompanyItem,
  RecordConversationItem,
} from '../backend/record_conversation/types';
import type { UploadedFileMetadata } from '../backend/record_conversation/uploadService';

interface AuditLogItem {
  id: string;
  user: string;
  timestamp: string;
  badge?: string;
  note?: string;
  isLatest?: boolean;
}

interface EvidenceAttachmentItem {
  id: string;
  name: string;
  size: string;
  type: 'pdf' | 'image' | 'text' | string;
  url: string;
}

interface ConversationDisplayItem {
  id: string;
  conversation_id: string;
  job_number?: string;
  company: string;
  source: 'Meeting' | 'WhatsApp' | string;
  date: string;
  pic: string;
  pic_role?: string;
  time?: string;
  summary?: string;
  status?: string;
  urgency_level?: string;
  need_assistance?: boolean;
  alert_status?: 'Pending' | 'In Progress' | 'Reviewed' | null;
  manager_notes?: string | null;
  manager_name?: string | null;
  manager_role?: string | null;
  responded_at?: string | null;
  document_urls?: string[];
  connected_job_numbers?: string[];
  evidence_attachments?: EvidenceAttachmentItem[];
  audit_logs?: AuditLogItem[];
  customer_id?: string;
  created_at?: string;
}

interface ScheduledMeetingOption {
  id: string;
  meetingDay?: string;
  scheduleType?: 'one_day' | 'weekly';
  meetingDate?: string | null;
  startTime?: string;
  endTime?: string;
  effectiveStartDate?: string | null;
  agenda?: string;
  status?: 'scheduled' | 'completed' | 'cancelled';
  isActive?: boolean;
}

const WEEKDAYS_UTC = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function ddMmYyyyToIso(value: string): string | null {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const dd = Number(match[1]);
  const mm = Number(match[2]);
  const yyyy = Number(match[3]);
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yyyy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function isoToDdMmYyyy(iso: string): string {
  const clean = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return '';
  const [yyyy, mm, dd] = clean.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

function doesMeetingOccurOnIsoDate(meeting: ScheduledMeetingOption, dateIso: string): boolean {
  if (meeting.isActive === false || meeting.status === 'cancelled') return false;
  if (meeting.effectiveStartDate && dateIso < meeting.effectiveStartDate.slice(0, 10)) {
    return false;
  }
  if (meeting.scheduleType === 'one_day') {
    return String(meeting.meetingDate || '').slice(0, 10) === dateIso;
  }
  if (meeting.scheduleType === 'weekly') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
    const [yyyy, mm, dd] = dateIso.split('-').map(Number);
    const weekday = WEEKDAYS_UTC[new Date(Date.UTC(yyyy, mm - 1, dd)).getUTCDay()];
    return String(meeting.meetingDay || '').toLowerCase() === weekday;
  }
  return false;
}

function getLatestRecordableMeetingDateIso(meeting: ScheduledMeetingOption, todayIso: string): string | null {
  if (meeting.isActive === false || meeting.status === 'cancelled') return null;
  if (meeting.scheduleType === 'one_day') {
    const d = String(meeting.meetingDate || '').slice(0, 10);
    if (!d || d > todayIso) return null;
    if (meeting.effectiveStartDate && d < meeting.effectiveStartDate.slice(0, 10)) return null;
    return d;
  }
  if (meeting.scheduleType === 'weekly') {
    const [yyyy, mm, dd] = todayIso.split('-').map(Number);
    const startUtc = Date.UTC(yyyy, mm - 1, dd);
    for (let offset = 0; offset <= 90; offset++) {
      const candidate = new Date(startUtc - offset * 86400000).toISOString().slice(0, 10);
      if (meeting.effectiveStartDate && candidate < meeting.effectiveStartDate.slice(0, 10)) break;
      if (doesMeetingOccurOnIsoDate(meeting, candidate)) return candidate;
    }
  }
  return null;
}

function isWhatsAppTxtFile(file: { name?: string; file_name?: string; type?: string; file_type?: string }): boolean {
  const fileName = (file.name || file.file_name || '').trim().toLowerCase();
  const ext = fileName.includes('.') ? fileName.split('.').pop() : '';
  const rawType = (file.type || file.file_type || '').trim().toLowerCase();
  const validType = !rawType || rawType === 'text/plain' || rawType === 'txt';
  return ext === 'txt' && validType;
}

function formatTimeWib(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
}

function formatDateDisplay(dateStr?: string | null): string {
  if (!dateStr) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) return dateStr;
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return dateStr.replace(/-/g, '/');
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [yyyy, mm, dd] = dateStr.split('-');
    return `${dd}/${mm}/${yyyy}`;
  }
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

const MOCK_FIGMA_CONVERSATIONS: ConversationDisplayItem[] = [
  {
    id: 'conv-figma-1',
    conversation_id: 'CONV-56757',
    company: 'PT. JPG Trans Indonesia',
    source: 'Meeting',
    date: '03/03/2026',
    pic: 'Aida',
    summary: 'Diskusi bersama Pak Hendra mengenai kepastian jadwal kontainer di Gate 3 Priok.',
    status: 'active',
    need_assistance: true,
    document_urls: [],
    connected_job_numbers: []
  },
  {
    id: 'conv-figma-2',
    conversation_id: 'CONV-56757',
    company: 'PT. DSV Transport Indonesia',
    source: 'Meeting',
    date: '03/03/2026',
    pic: 'Aida',
    summary: 'Pembahasan dokumen meeting dan penanganan kendala customs clearance.',
    status: 'active',
    need_assistance: false,
    document_urls: [],
    connected_job_numbers: []
  },
  {
    id: 'conv-figma-3',
    conversation_id: 'CONV-56758',
    company: 'PT. Geodis Freight Forwarding',
    source: 'WhatsApp',
    date: '03/03/2026',
    pic: 'Wulan',
    summary: 'Export chat WhatsApp perihal jadwal kedatangan kargo impor.',
    status: 'active',
    need_assistance: true,
    document_urls: [],
    connected_job_numbers: []
  },
  {
    id: 'conv-figma-4',
    conversation_id: 'CONV-56758',
    company: 'PT. Geodis Freight Forwarding',
    source: 'WhatsApp',
    date: '03/03/2026',
    pic: 'Wulan',
    summary: 'Update status pengiriman dan respon dari tim operasional lapangan.',
    status: 'active',
    need_assistance: false,
    document_urls: [],
    connected_job_numbers: []
  },
  {
    id: 'conv-figma-5',
    conversation_id: 'CONV-56758',
    company: 'PT. Geodis Freight Forwarding',
    source: 'WhatsApp',
    date: '03/03/2026',
    pic: 'Wulan',
    summary: 'Konfirmasi penyelesaian tagihan dan serah terima dokumen kargo.',
    status: 'active',
    need_assistance: false,
    document_urls: [],
    connected_job_numbers: []
  }
];

interface InteractionTabProps {
  currentUser?: {
    name: string;
    role: string;
    email?: string;
  };
}

export default function InteractionTab({ currentUser }: InteractionTabProps = {}) {
  const { t, language } = useLanguage();
  const searchParams = useSearchParams();
  const openConvParam = searchParams.get('open_conv_id');
  const wantsNeedAssist =
    searchParams.get('need_assist') === 'true' ||
    searchParams.get('need_assist') === 'yes' ||
    searchParams.get('need_backup') === 'true' ||
    searchParams.get('need_backup') === 'yes';
  // State nama akun aktif & role untuk PIC & Hak Akses
  const [activeUserName, setActiveUserName] = useState<string>(() => {
    if (currentUser?.name && currentUser.name.trim()) return currentUser.name.trim();
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('andima_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.name && parsed.name.trim()) return parsed.name.trim();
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

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('andima_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.name && parsed.name.trim()) setActiveUserName(parsed.name.trim());
          if (parsed?.role && parsed.role.trim()) setActiveUserRole(parsed.role.trim());
        }
      } catch (error) { console.error(error); }
    }

    // Selalu sinkronkan dengan akun yang sedang login di sesi server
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
      .catch(() => { });

    return () => { active = false; };
  }, [currentUser]);

  // State untuk Fitur Bantuan Footer "Need Assistance?"
  const [assistanceChoice, setAssistanceChoice] = useState<boolean | null>(null);
  const [assistanceNotice, setAssistanceNotice] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState('All Channel');
  const [dateFilter, setDateFilter] = useState('All Dates');
  const [statusFilter, setStatusFilter] = useState('All Status');

  // Dropdown Open States
  const [isChannelDropdownOpen, setIsChannelDropdownOpen] = useState(false);
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);

  const channelDropdownRef = useRef<HTMLDivElement | null>(null);
  const dateDropdownRef = useRef<HTMLDivElement | null>(null);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Data States (Connected to Database)
  const [conversations, setConversations] = useState<ConversationDisplayItem[]>([]);
  const [customerList, setCustomerList] = useState<CompanyItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Detail Modal States
  const [selectedConversation, setSelectedConversation] = useState<ConversationDisplayItem | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isEditDetailMode, setIsEditDetailMode] = useState(false);
  const [editSummary, setEditSummary] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editJobNumbers, setEditJobNumbers] = useState<string[]>([]);
  const [editAttachments, setEditAttachments] = useState<EvidenceAttachmentItem[]>([]);
  const [editAuditLogs, setEditAuditLogs] = useState<AuditLogItem[]>([]);
  const [isSavingDetail, setIsSavingDetail] = useState(false);
  const [isResolvingBackup, setIsResolvingBackup] = useState(false);
  const [isManagerFromServer, setIsManagerFromServer] = useState<boolean | null>(null);
  const [detailSuccessMsg, setDetailSuccessMsg] = useState<string | null>(null);

  // Create Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [linkedMeetingId, setLinkedMeetingId] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] = useState('');
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [jobNumberInput, setJobNumberInput] = useState('');
  const [isJobNumberDropdownOpen, setIsJobNumberDropdownOpen] = useState(false);
  const [recordDate, setRecordDate] = useState('');
  const [createNeedAssistance, setCreateNeedAssistance] = useState<boolean>(false);
  const [isManagerFeedbackModalOpen, setIsManagerFeedbackModalOpen] = useState(false);
  const [customerMeetings, setCustomerMeetings] = useState<ScheduledMeetingOption[]>([]);
  const [isLoadingCustomerMeetings, setIsLoadingCustomerMeetings] = useState(false);

  // Format date digits with slashes automatically (DD/MM/YYYY)
  const formatWithSlashes = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  };

  type I18nError =
    | { key: string; fallback: string; params?: Record<string, string | number> }
    | { raw: string };

  const resolveErrorText = (err: I18nError | null | undefined): string | null => {
    if (!err) return null;
    if ('raw' in err) return err.raw;
    return t(err.key, err.fallback, err.params);
  };

  const [channelSelection, setChannelSelection] = useState<'WhatsApp' | 'Meeting' | null>(null);
  const [channelError, setChannelError] = useState<I18nError | null>(null);
  const [recordSummary, setRecordSummary] = useState('');
  const [summaryError, setSummaryError] = useState<I18nError | null>(null);
  const [attachmentError, setAttachmentError] = useState<I18nError | null>(null);
  const [dateError, setDateError] = useState<I18nError | null>(null);
  const [newUploadedFiles, setNewUploadedFiles] = useState<UploadedFileMetadata[]>([]);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [successToast, setSuccessToast] = useState<{ title: string; subtitle: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createFormErrors, setCreateFormErrors] = useState<I18nError[]>([]);

  // Batas ringkasan: Maksimal 100 kata, dan 1 kata dibatasi maksimal 25 karakter.
  const MAX_SUMMARY_WORDS = 100;
  const MAX_WORD_CHARS = 25;
  const MAX_SUMMARY_CHARS = 2600;

  const todayJakartaIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

  /** Tanggal format dd/mm/yyyy dianggap masa depan bila melewati hari ini (WIB). */
  const isFutureRecordDate = (value: string): boolean => {
    const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return false;
    return `${match[3]}-${match[2]}-${match[1]}` > todayJakartaIso();
  };

  const getWordCount = (str: string): number => {
    return str.trim() ? str.trim().split(/\s+/).filter(Boolean).length : 0;
  };

  /** Memotong kata yang melebihi 25 karakter dan teks yang melebihi 100 kata dengan tetap mempertahankan spasi format */
  const sanitizeSummaryText = (
    text: string,
    maxWords: number = MAX_SUMMARY_WORDS,
    maxWordLen: number = MAX_WORD_CHARS
  ): string => {
    if (!text) return '';
    const parts = text.split(/(\s+)/);
    let wordCount = 0;
    let result = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isWhitespace = i % 2 === 1;

      if (isWhitespace) {
        if (wordCount >= maxWords) {
          break;
        }
        result += part;
      } else {
        if (part.length > 0) {
          if (wordCount >= maxWords) {
            break;
          }
          wordCount++;
          result += part.slice(0, maxWordLen);
        }
      }
    }
    return result;
  };

  /**
   * Menangani pengetikan pada summary:
   * - Maksimal 100 kata.
   * - Maksimal 25 karakter per kata. Jika sudah 25 karakter, tulisan langsung stop
   *   dan hanya bisa dilanjut jika menekan spasi/enter ke kata baru.
   */
  const handleKeyDownMaxWords = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    currentVal: string,
    maxWords: number = MAX_SUMMARY_WORDS,
    maxWordLength: number = MAX_WORD_CHARS
  ) => {
    // Tombol kontrol, navigasi, dan hapus selalu diizinkan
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

    // Jika menekan Space atau Enter
    if (e.key === ' ' || e.key === 'Enter') {
      if (words.length >= maxWords) {
        if (selectionStart >= currentVal.trimEnd().length) {
          e.preventDefault();
          setSummaryError({
            key: 'recordConversation.summaryMaxWordsError',
            fallback: `Maximum of ${maxWords} words reached. Cannot add more words.`,
            params: { maxWords },
          });
          return;
        }
      }
      setSummaryError(null);
      return;
    }

    // Karakter tunggal yang diketik (huruf, angka, simbol)
    if (e.key.length === 1) {
      // Cari batas kata yang sedang diedit di posisi kursor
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

      // 1. Batasan 25 karakter per kata: langsung stop jika sudah 25 karakter
      if (projectedWordLen > maxWordLength) {
        e.preventDefault();
        setSummaryError({
          key: 'recordConversation.summaryMaxWordCharsError',
          fallback: `A single word has reached the ${maxWordLength}-character limit. Press space to continue to a new word.`,
          params: { maxChars: maxWordLength },
        });
        return;
      }

      // 2. Batasan 100 kata: jika sudah 100 kata dan mencoba memulai kata baru
      const isStartingNewWord = (currentWord.length === 0 || (currentWord.length - selectedLen === 0));
      if (words.length >= maxWords && isStartingNewWord) {
        e.preventDefault();
        setSummaryError({
          key: 'recordConversation.summaryMaxWordsError',
          fallback: `Maximum of ${maxWords} words reached. Cannot add more words.`,
          params: { maxWords },
        });
        return;
      }
    }
  };

  const accountDropdownRef = useRef<HTMLDivElement | null>(null);
  const jobNumberDropdownRef = useRef<HTMLDivElement | null>(null);
  const createFileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const uploadSessionIdRef = useRef(0);

  const cancelOngoingUploads = () => {
    uploadSessionIdRef.current += 1;
    if (uploadAbortControllerRef.current) {
      uploadAbortControllerRef.current.abort();
      uploadAbortControllerRef.current = null;
    }
    setIsUploadingFile(false);
    if (createFileInputRef.current) createFileInputRef.current.value = '';
  };

  const handleCloseCreateModal = () => {
    cancelOngoingUploads();
    setNewUploadedFiles([]);
    setAttachmentError(null);
    setChannelError(null);
    setCreateFormErrors([]);
    setDateError(null);
    setSummaryError(null);
    setIsCreateModalOpen(false);
  };

  useEffect(() => {
    return () => {
      cancelOngoingUploads();
    };
  }, []);

  const handleCloseManagerFeedbackModal = () => {
    setIsManagerFeedbackModalOpen(false);
    if (selectedConversation) {
      setIsDetailModalOpen(true);
    }
  };

  // Auto-dismiss save success notification after 4 seconds
  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => {
        setSuccessToast(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  // Auto-dismiss error toast after 5 seconds
  useEffect(() => {
    if (actionError) {
      const timer = setTimeout(() => setActionError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [actionError]);

  useEscapeKey(handleCloseCreateModal, isCreateModalOpen);
  useEscapeKey(() => setIsDetailModalOpen(false), isDetailModalOpen);
  useEscapeKey(handleCloseManagerFeedbackModal, isManagerFeedbackModalOpen);

  // Lightbox Preview Modal
  const [previewModal, setPreviewModal] = useState<{
    isOpen: boolean;
    url: string;
    title: string;
  } | null>(null);
  const [previewTextState, setPreviewTextState] = useState<{
    loading: boolean;
    content: string;
    error: string | null;
  }>({ loading: false, content: '', error: null });

  useEscapeKey(() => setPreviewModal(null), Boolean(previewModal?.isOpen));

  const getPreviewExt = (title: string, url: string): string => {
    const cleanTitle = (title || '').split('?')[0].split('#')[0];
    const fromTitle = cleanTitle.includes('.') ? cleanTitle.split('.').pop()?.toLowerCase() || '' : '';
    if (fromTitle) return fromTitle;
    const cleanUrl = (url || '').split('?')[0].split('#')[0];
    return cleanUrl.includes('.') ? cleanUrl.split('.').pop()?.toLowerCase() || '' : '';
  };

  const getPreviewKind = (
    title: string,
    url: string
  ): 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'unsupported' => {
    const ext = getPreviewExt(title, url);
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext)) return 'image';
    if (['mp4', 'webm', 'ogg', 'mov', 'm4v'].includes(ext)) return 'video';
    if (['mp3', 'wav', 'm4a', 'aac', 'flac'].includes(ext)) return 'audio';
    if (ext === 'pdf') return 'pdf';
    if (
      ['txt', 'log', 'csv', 'json', 'md', 'scss', 'sass', 'css', 'xml', 'yml', 'yaml', 'ts', 'tsx', 'js', 'jsx', 'sql', 'ini'].includes(
        ext
      )
    ) {
      return 'text';
    }
    return 'unsupported';
  };

  const getInlinePreviewUrl = (url: string, title: string): string => {
    if (!url) return '';
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    return `/api/record-conversation/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(title || 'attachment')}&inline=1`;
  };

  useEffect(() => {
    if (!previewModal?.isOpen) {
      setPreviewTextState({ loading: false, content: '', error: null });
      return;
    }
    const kind = getPreviewKind(previewModal.title, previewModal.url);
    if (kind !== 'text') {
      setPreviewTextState({ loading: false, content: '', error: null });
      return;
    }

    const controller = new AbortController();
    setPreviewTextState({ loading: true, content: '', error: null });

    fetch(getInlinePreviewUrl(previewModal.url, previewModal.title), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Gagal memuat pratinjau file.');
        const text = await res.text();
        setPreviewTextState({
          loading: false,
          content: text.slice(0, 200000),
          error: null,
        });
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setPreviewTextState({
          loading: false,
          content: '',
          error: err?.message || 'Pratinjau teks tidak dapat dimuat.',
        });
      });

    return () => controller.abort();
  }, [previewModal?.isOpen, previewModal?.url, previewModal?.title]);

  // Lock background scroll while any modal is open.
  useEffect(() => {
    const anyModalOpen = isCreateModalOpen || isDetailModalOpen || isManagerFeedbackModalOpen || Boolean(previewModal?.isOpen);
    if (!anyModalOpen) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, [isCreateModalOpen, isDetailModalOpen, isManagerFeedbackModalOpen, previewModal?.isOpen]);

  // Close dropdowns on outside click/tap
  useEffect(() => {
    function handleDocumentClick(e: PointerEvent) {
      const target = e.target as Node;
      if (channelDropdownRef.current && !channelDropdownRef.current.contains(target)) {
        setIsChannelDropdownOpen(false);
      }
      if (dateDropdownRef.current && !dateDropdownRef.current.contains(target)) {
        setIsDateDropdownOpen(false);
      }
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(target)) {
        setIsAccountDropdownOpen(false);
      }
      if (jobNumberDropdownRef.current && !jobNumberDropdownRef.current.contains(target)) {
        setIsJobNumberDropdownOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleDocumentClick);
    return () => {
      document.removeEventListener('pointerdown', handleDocumentClick);
    };
  }, []);

  // Load database conversations & customer list
  const loadData = async () => {
    setLoading(true);
    try {
      const [customers, convRes] = await Promise.all([
        fetchApiCustomers(),
        fetchApiConversations({ limit: 100 })
      ]);

      setCustomerList(customers || []);

      if (customers && customers.length > 0) {
        const firstCust = customers[0];
        const defaultAcc = `${firstCust.company_name} (${firstCust.customer_code || 'CUST-001'})`;
        setSelectedAccount(prev => prev || defaultAcc);
      }

      if (convRes.data && convRes.data.length > 0) {
        const mappedDb: ConversationDisplayItem[] = convRes.data.map((c: RecordConversationItem) => {
          let convCode = c.id;
          if (c.id && !c.id.startsWith('CONV-') && c.id.length > 8) {
            convCode = `CONV-${c.id.slice(0, 8).toUpperCase()}`;
          }

          const attachments: EvidenceAttachmentItem[] = (c.document_urls && c.document_urls.length > 0)
            ? c.document_urls.map((url, uIdx) => {
              const fileName = fileNameFromUrl(url, `Attachment_${uIdx + 1}`);
              return {
                id: `att-db-${c.id}-${uIdx}`,
                name: fileName,
                size: 'Dokumen',
                type: fileTypeFromName(fileName, 'file'),
                url
              };
            })
            : [];

          const displayJob = c.job_number
            ? (c.job_number.startsWith('#') ? c.job_number : `#${c.job_number}`)
            : '-';

          return {
            id: c.id,
            conversation_id: convCode,
            job_number: displayJob,
            company: c.company_name || '-',
            source: c.channel_type === 'WhatsApp' ? 'WhatsApp' : 'Meeting',
            date: formatDateDisplay(c.conversation_date),
            time: formatTimeWib(c.created_at) ? `${formatTimeWib(c.created_at)} WIB` : undefined,
            pic: c.sales_pic_name || 'Sales Executive',
            pic_role: c.sales_pic_role,
            summary: c.summary || '',
            status: c.status || 'active',
            urgency_level: c.urgency_level || 'standard',
            need_assistance: c.need_assistance,
            alert_status: c.alert_status ?? null,
            manager_notes: c.manager_notes ?? null,
            manager_name: c.manager_name ?? null,
            manager_role: c.manager_role ?? null,
            responded_at: c.responded_at ?? null,
            document_urls: c.document_urls || [],
            connected_job_numbers: displayJob !== '-' ? [displayJob] : [],
            evidence_attachments: attachments,
            customer_id: c.customer_id,
            created_at: c.created_at,
          };
        });

        setConversations(mappedDb);
      } else {
        setConversations([]);
      }
    } catch (err) {
      console.error('Error loading database conversations:', err);
      setConversations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const matchedCreateCustomer = customerList.find((c) => {
    const optionStr = `${c.company_name} (${c.customer_code || 'CUST-001'})`;
    return optionStr === selectedAccount || c.company_name.toLowerCase() === selectedAccount.toLowerCase();
  });

  // Load scheduled meetings for the selected customer whenever Create Modal is open.
  useEffect(() => {
    if (!isCreateModalOpen || !matchedCreateCustomer?.company_list_id) {
      setCustomerMeetings([]);
      setIsLoadingCustomerMeetings(false);
      return;
    }

    let active = true;
    setIsLoadingCustomerMeetings(true);
    fetch(`/api/v1/customers/${matchedCreateCustomer.company_list_id}/meetings`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        const rows: ScheduledMeetingOption[] = Array.isArray(json?.data)
          ? json.data.filter((m: ScheduledMeetingOption) => m.isActive !== false && m.status !== 'cancelled')
          : [];
        setCustomerMeetings(rows);
      })
      .catch(() => {
        if (active) setCustomerMeetings([]);
      })
      .finally(() => {
        if (active) setIsLoadingCustomerMeetings(false);
      });

    return () => { active = false; };
  }, [isCreateModalOpen, matchedCreateCustomer?.company_list_id]);

  // Auto-align date to a valid scheduled meeting when Meeting channel is active and meetings load.
  useEffect(() => {
    if (!isCreateModalOpen || channelSelection !== 'Meeting' || isLoadingCustomerMeetings) return;

    const todayIso = todayJakartaIso();
    const currentIso = ddMmYyyyToIso(recordDate);

    if (linkedMeetingId) {
      const linked = customerMeetings.find((m) => m.id === linkedMeetingId);
      if (linked) {
        if (linked.scheduleType === 'one_day' && linked.meetingDate && linked.meetingDate <= todayIso) {
          const formatted = isoToDdMmYyyy(linked.meetingDate);
          if (formatted && formatted !== recordDate) {
            setRecordDate(formatted);
            setDateError(null);
          }
          return;
        }
        if (currentIso && doesMeetingOccurOnIsoDate(linked, currentIso)) {
          return;
        }
      }
    }

    if (currentIso && customerMeetings.some((m) => doesMeetingOccurOnIsoDate(m, currentIso))) {
      return;
    }

    for (const m of customerMeetings) {
      const latestIso = getLatestRecordableMeetingDateIso(m, todayIso);
      if (latestIso) {
        setRecordDate(isoToDdMmYyyy(latestIso));
        setLinkedMeetingId(m.id);
        setDateError(null);
        return;
      }
    }
  }, [isCreateModalOpen, channelSelection, isLoadingCustomerMeetings, customerMeetings, linkedMeetingId, recordDate]);

  // Auto-open Detail Modal if URL query param contains open_conv_id or need_assist.
  // Depends on searchParams so it also fires when only the query changes (same page).
  useEffect(() => {
    if (conversations.length === 0) return;

    try {
      if (openConvParam || wantsNeedAssist) {
        let targetItem = conversations.find(c => c.id === openConvParam || c.conversation_id === openConvParam);
        if (!targetItem && wantsNeedAssist) {
          targetItem = conversations.find(c => c.need_assistance === true);
        }

        if (targetItem) {
          handleOpenDetail(targetItem);
          const newUrl = window.location.pathname;
          window.history.replaceState({}, '', newUrl);
        }
      }
    } catch (e) {
      console.error('Error auto-opening conversation detail from URL:', e);
    }
  }, [conversations, openConvParam, wantsNeedAssist]);

  // Role comes from the server; localStorage is only a first-render fallback.
  useEffect(() => {
    let active = true;
    fetch('/api/v1/navigation/sidebar', { cache: 'no-store' })
      .then((response) => response.json())
      .then((result) => {
        if (active && result?.success) setIsManagerFromServer(Boolean(result.data?.isManager));
      })
      .catch(() => { });
    return () => { active = false; };
  }, []);

  // Handle URL query parameters from Meeting Schedule (+ Record Conversation) or Company List
  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const meetingId = urlParams.get('meeting_id');
      const customerId = urlParams.get('customer_id');
      const customerName = urlParams.get('customer_name');

      if (meetingId || customerId || customerName) {
        if (meetingId) {
          setLinkedMeetingId(meetingId);
        }
        setChannelSelection('Meeting');
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yyyy = now.getFullYear();
        setRecordDate(`${dd}/${mm}/${yyyy}`);

        if (customerList.length > 0) {
          const matched = customerList.find(c =>
            (customerId && (c.company_list_id === customerId || (c as any).id === customerId)) ||
            (customerName && c.company_name.toLowerCase().includes(customerName.toLowerCase()))
          );
          if (matched) {
            setSelectedAccount(`${matched.company_name} (${matched.customer_code || 'CUST-001'})`);
          } else if (customerName) {
            setSelectedAccount(customerName);
          }
        } else if (customerName) {
          setSelectedAccount(customerName);
        }

        setIsCreateModalOpen(true);
      }
    } catch (e) {
      console.error('Error handling URL query parameters for record conversation:', e);
    }
  }, [customerList]);

  const isManager = isManagerFromServer ?? (
    activeUserRole.toLowerCase().includes('manager') ||
    activeUserRole.toLowerCase().includes('manajemen') ||
    activeUserRole.toLowerCase().includes('director')
  );

  // Export Text Summary Helper Function
  const handleExportTextSummary = (item: ConversationDisplayItem) => {
    try {
      const textContent = `================================================
RECORD CUSTOMER CONVERSATION SUMMARY
PT. ANDIMA TRANSPORTINDO
================================================

Company / Client: ${item.company}
Channel Type    : ${item.source}
Date            : ${item.date || '-'}
PIC / Agent     : ${item.pic}
Status          : ${item.status || 'active'}

------------------------------------------------
TEXT SUMMARY / CONCLUSION:
------------------------------------------------
${item.summary || 'Tidak ada ringkasan percakapan.'}

================================================
Exported on: ${new Date().toLocaleString('id-ID')}
================================================`;

      const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Summary_${item.company.replace(/[^a-zA-Z0-9]/g, '_')}.txt`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Export text summary error:', err);
      setActionError('Gagal mengekspor Text Summary.');
    }
  };

  // Export PDF Summary using shared PT. ANDIMA TRANSPORTINDO worksheet template
  const handleDownloadSummaryPdf = (item: ConversationDisplayItem) => {
    try {
      const summaryText = item.summary || 'Discussed recent shipment delays. Customer requested schedule adjustment for container #2 and re-verification of documentation at Tanjung Priok Port.';
      const fileName = `Summary_${item.company.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
      const docCode = item.conversation_id || item.id.slice(0, 8).toUpperCase();
      const printedAt = new Date().toLocaleString('en-GB', {
        day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      }).replace(',', '');
      const attachments = item.evidence_attachments || [];

      downloadWorksheetPdf({
        fileName,
        subtitle: `Conversation Record #${docCode} | ${printedAt}`,
        leftMeta: [
          { label: 'Company', value: item.company || '-' },
          { label: 'Channel', value: item.source || '-' },
          { label: 'Job No.', value: item.job_number || item.connected_job_numbers?.join(', ') || '-' },
          { label: 'Status', value: item.status || 'Active' },
        ],
        rightMeta: [
          { label: 'Reference No.', value: docCode },
          { label: 'Date', value: formatDateDisplay(item.date) || '-' },
          { label: 'Time', value: item.time || '-' },
          { label: 'Need Backup', value: item.need_assistance ? (item.alert_status || 'Pending') : 'No' },
        ],
        companyHighlight: item.company,
        sections: [
          {
            title: 'Conversation Summary',
            paragraphs: [summaryText],
          },
          {
            title: 'Evidence Attachments',
            detailHeader: 'Type / Size',
            rows: attachments.length > 0
              ? attachments.map((att, idx) => {
                  const resolvedType = (
                    att.type && att.type !== 'file' ? att.type : fileTypeFromName(att.name, 'file')
                  ).toUpperCase();
                  return {
                    no: String(idx + 1),
                    item: att.name,
                    detail: `${resolvedType} - ${att.size || '-'}`,
                  };
                })
              : [{ no: '-', item: 'No file attachments', detail: '-' }],
          },
        ],
        roleName: item.pic_role || activeUserRole || 'Sales Executive',
        createdBy: item.pic || activeUserName || '-',
      });
      setIsDetailModalOpen(false);
      setSuccessToast({
        title: '',
        subtitle: t(
          'recordConversation.toastAttachmentDownloadedSubtitle',
          '{fileName} has been downloaded',
          { fileName }
        ),
      });
    } catch (err) {
      console.error('Download summary PDF error:', err);
      handleExportTextSummary(item);
      setIsDetailModalOpen(false);
    }
  };

  // Direct Attachment Download Handler without opening browser tab
  const handleDownloadAttachment = async (fileUrl: string, fileName: string) => {
    const downloaded = await downloadRecordAttachment(fileUrl, fileName);
    if (downloaded) {
      setSuccessToast({
        title: '',
        subtitle: t(
          'recordConversation.toastAttachmentDownloadedSubtitle',
          '{fileName} has been downloaded',
          { fileName }
        ),
      });
    }
  };

  // Footer Need Assistance Handler
  const handleAssistanceChoice = (needHelp: boolean) => {
    setAssistanceChoice(needHelp);
    if (needHelp) {
      setAssistanceNotice('Permintaan bantuan telah dicatat. Tim Support / Dispatcher akan segera menghubungi Anda.');
    } else {
      setAssistanceNotice('Terima kasih. Konfirmasi "Tidak Membutuhkan Bantuan" telah tersimpan.');
    }
    setTimeout(() => setAssistanceNotice(null), 4000);
  };

  // Filtered rows (Global Search & All Active Filters)
  const filteredRows = conversations.filter(item => {
    // Global Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchComp = item.company.toLowerCase().includes(q);
      const matchId = item.conversation_id.toLowerCase().includes(q);
      const matchPic = item.pic.toLowerCase().includes(q);
      const matchSummary = (item.summary || '').toLowerCase().includes(q);
      const matchJob = (item.job_number || '').toLowerCase().includes(q);
      if (!matchComp && !matchId && !matchPic && !matchSummary && !matchJob) {
        return false;
      }
    }

    // Channel filter
    if (channelFilter !== 'All Channel' && channelFilter !== 'All Channels') {
      if (item.source.toLowerCase() !== channelFilter.toLowerCase()) {
        return false;
      }
    }

    // Status filter
    if (statusFilter !== 'All Status' && statusFilter !== 'All Statuses') {
      if ((item.status || 'active').toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
    }

    // Period / Date filter
    if (dateFilter !== 'All Dates' && dateFilter !== 'All Periods') {
      if (dateFilter === 'Today') {
        const todayStr = formatDateDisplay(new Date().toISOString());
        if (item.date !== todayStr) return false;
      } else if (dateFilter === 'This Week') {
        const now = new Date();
        const pastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (item.date && /^\d{2}\/\d{2}\/\d{4}$/.test(item.date)) {
          const [dd, mm, yyyy] = item.date.split('/').map(Number);
          const itemD = new Date(yyyy, mm - 1, dd);
          if (itemD < pastWeek || itemD > now) return false;
        }
      } else if (dateFilter === 'This Month') {
        const now = new Date();
        const currentMm = String(now.getMonth() + 1).padStart(2, '0');
        const currentYyyy = String(now.getFullYear());
        if (item.date && /^\d{2}\/\d{2}\/\d{4}$/.test(item.date)) {
          const [, mm, yyyy] = item.date.split('/');
          if (mm !== currentMm || yyyy !== currentYyyy) return false;
        }
      } else if (item.date !== dateFilter) {
        return false;
      }
    }

    return true;
  });

  // Calculate Pagination
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const validCurrentPage = Math.min(currentPage, totalPages);
  const pagedRows = filteredRows.slice((validCurrentPage - 1) * pageSize, validCurrentPage * pageSize);

  // Real Customer Options from Database
  const accountOptions = customerList.map(
    c => `${c.company_name} (${c.customer_code || 'CUST-001'})`
  );

  // Export CSV
  const handleExportCSV = () => {
    try {
      const headers = ['Company', 'Source', 'Date', 'PIC', 'Summary', 'Status'];
      const rows = filteredRows.map(r => [
        `"${r.company.replace(/"/g, '""')}"`,
        `"${r.source}"`,
        `"${r.date}"`,
        `"${r.pic}"`,
        `"${(r.summary || '').replace(/"/g, '""')}"`,
        `"${r.status || 'active'}"`
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Record_Customer_Conversation_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Export failed:', err);
      setActionError('Gagal mengekspor data.');
    }
  };

  // Open Detail Modal
  const handleOpenDetail = (item: ConversationDisplayItem) => {
    setSelectedConversation(item);
    setIsEditDetailMode(false);
    setEditSummary(item.summary || '');
    setEditStatus(item.status || 'active');

    if (item.connected_job_numbers && item.connected_job_numbers.length > 0) {
      setEditJobNumbers([...item.connected_job_numbers]);
    } else if (item.job_number && item.job_number !== '-') {
      setEditJobNumbers([item.job_number]);
    } else {
      setEditJobNumbers([]);
    }

    if (item.evidence_attachments && item.evidence_attachments.length > 0) {
      setEditAttachments(item.evidence_attachments);
    } else if (item.document_urls && item.document_urls.length > 0) {
      const mappedDocs: EvidenceAttachmentItem[] = item.document_urls.map((url, idx) => {
        const fileName = fileNameFromUrl(url, `Attachment_${idx + 1}`);
        return {
          id: `att-doc-${idx}-${Date.now()}`,
          name: fileName,
          size: 'Dokumen',
          type: fileTypeFromName(fileName, 'file'),
          url
        };
      });
      setEditAttachments(mappedDocs);
    } else {
      setEditAttachments([]);
    }

    setEditAuditLogs(item.audit_logs || []);
    setDetailSuccessMsg(null);
    setIsDetailModalOpen(true);
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    cancelOngoingUploads();
    setCreateFormErrors([]);
    setChannelError(null);
    setSummaryError(null);
    setAttachmentError(null);
    setDateError(null);
    if (accountOptions.length > 0) {
      setSelectedAccount(accountOptions[0]);
    } else {
      setSelectedAccount('');
    }
    setJobNumberInput('');
    setLinkedMeetingId(null);

    const todayIso = todayJakartaIso();
    setRecordDate(isoToDdMmYyyy(todayIso));

    setChannelSelection(null);
    setRecordSummary('');
    setNewUploadedFiles([]);
    setCreateNeedAssistance(false);
    setIsCreateModalOpen(true);
  };

  // Switch channel with automatic .txt validation and meeting schedule alignment.
  const handleChannelSelectionChange = (newChannel: 'WhatsApp' | 'Meeting') => {
    if (isUploadingFile) {
      cancelOngoingUploads();
    }
    setChannelSelection(newChannel);
    setChannelError(null);
    setAttachmentError(null);
    setCreateFormErrors([]);
    setDateError(null);

    if (newChannel === 'WhatsApp') {
      setLinkedMeetingId(null);
      if (newUploadedFiles.length > 0) {
        const invalidFiles = newUploadedFiles.filter((f) => !isWhatsAppTxtFile(f));
        if (invalidFiles.length > 0) {
          const validFiles = newUploadedFiles.filter((f) => isWhatsAppTxtFile(f));
          setNewUploadedFiles(validFiles);
          setAttachmentError({
            key: 'recordConversation.whatsappRemovedFilesError',
            fallback: 'Removed ({files}) because WhatsApp channel only accepts .txt files.',
            params: { files: invalidFiles.map((i) => i.file_name).join(', ') },
          });
        }
      }
      return;
    }

    if (newChannel === 'Meeting' && !isLoadingCustomerMeetings && customerMeetings.length > 0) {
      const todayIso = todayJakartaIso();
      const currentIso = ddMmYyyyToIso(recordDate);
      const existingMatch = currentIso ? customerMeetings.find((m) => doesMeetingOccurOnIsoDate(m, currentIso)) : null;
      if (existingMatch) {
        setLinkedMeetingId(existingMatch.id);
      } else {
        for (const m of customerMeetings) {
          const latestIso = getLatestRecordableMeetingDateIso(m, todayIso);
          if (latestIso) {
            setRecordDate(isoToDdMmYyyy(latestIso));
            setLinkedMeetingId(m.id);
            break;
          }
        }
      }
    }
  };

  // Upload file in Create Modal with 5 MB & WhatsApp .txt validation
  const handleCreateFileUpload = async (files: FileList | File[] | null) => {
    if (!files) return;
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    setAttachmentError(null);

    if (newUploadedFiles.length + fileList.length > 5) {
      setAttachmentError({
        key: 'recordConversation.attachmentMaxCountError',
        fallback: 'Maximum of 5 attachment files per conversation.',
      });
      if (createFileInputRef.current) createFileInputRef.current.value = '';
      return;
    }

    for (const file of fileList) {
      // Lecturer Rule 4: Ukuran attachment lebih dari 5 MB -> Menolak attachment
      if (file.size > 5 * 1024 * 1024) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        setAttachmentError({
          key: 'recordConversation.attachmentMaxSizeError',
          fallback: `Attachment "${file.name}" (${sizeMb} MB) exceeds the 5 MB maximum limit.`,
          params: { fileName: file.name, sizeMb },
        });
        if (createFileInputRef.current) createFileInputRef.current.value = '';
        return;
      }

      if (channelSelection === 'WhatsApp' && !isWhatsAppTxtFile(file)) {
        const ext = file.name.includes('.')
          ? file.name.split('.').pop()?.toLowerCase() || ''
          : t('recordConversation.unknownExtLabel', 'no extension');
        setAttachmentError({
          key: 'recordConversation.attachmentInvalidTypeError',
          fallback: `File "${file.name}" (.${ext}) is not allowed. WhatsApp channel only accepts .txt files.`,
          params: { fileName: file.name, ext },
        });
        if (createFileInputRef.current) createFileInputRef.current.value = '';
        return;
      }
    }

    cancelOngoingUploads();
    const sessionId = ++uploadSessionIdRef.current;
    const controller = new AbortController();
    uploadAbortControllerRef.current = controller;
    setIsUploadingFile(true);
    try {
      for (const file of fileList) {
        if (controller.signal.aborted || uploadSessionIdRef.current !== sessionId) {
          break;
        }
        const res = await uploadApiFile(file, channelSelection, controller.signal);
        if (controller.signal.aborted || uploadSessionIdRef.current !== sessionId || res.aborted) {
          break;
        }
        if (res.success && res.data) {
          setNewUploadedFiles(prev => [...prev, res.data!]);
        } else {
          setAttachmentError({
            key: 'recordConversation.attachmentUploadFailedError',
            fallback: `Failed to upload "${file.name}": ${res.error || 'Server or storage error.'}`,
            params: {
              fileName: file.name,
              reason: res.error || t('recordConversation.serverStorageErrorLabel', 'Server or storage error.'),
            },
          });
        }
      }
    } catch (err: any) {
      if (!controller.signal.aborted && uploadSessionIdRef.current === sessionId && err?.name !== 'AbortError') {
        console.error('File upload error:', err);
        setAttachmentError({
          key: 'recordConversation.attachmentUploadFailedError',
          fallback: `Failed to upload: ${err?.message || 'Connection error.'}`,
          params: {
            fileName: fileList[0]?.name || 'file',
            reason: err?.message || t('recordConversation.connectionErrorLabel', 'Connection error.'),
          },
        });
      }
    } finally {
      if (uploadSessionIdRef.current === sessionId) {
        uploadAbortControllerRef.current = null;
        setIsUploadingFile(false);
        if (createFileInputRef.current) createFileInputRef.current.value = '';
      }
    }
  };

  // Submit New Conversation to Database collecting all missing/invalid field errors together
  const handleSubmitNewConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFormErrors([]);
    setChannelError(null);
    setDateError(null);
    setSummaryError(null);

    const nextErrors: I18nError[] = [];
    const hasAccount = Boolean(selectedAccount.trim());
    const hasDate = Boolean(recordDate.trim());
    const formattedDateIso = hasDate ? ddMmYyyyToIso(recordDate) : null;
    const summaryText = recordSummary.trim();

    if (!hasAccount) {
      nextErrors.push({
        key: 'recordConversation.customerRequiredError',
        fallback: 'Customer must be selected.',
      });
    }

    if (!hasDate) {
      const msg: I18nError = {
        key: 'recordConversation.dateRequiredError',
        fallback: 'Date is required.',
      };
      setDateError(msg);
      nextErrors.push(msg);
    } else if (!formattedDateIso) {
      const msg: I18nError = {
        key: 'recordConversation.invalidDateError',
        fallback: 'Invalid date. Use DD/MM/YYYY format.',
      };
      setDateError(msg);
      nextErrors.push(msg);
    } else if (isFutureRecordDate(recordDate)) {
      const msg: I18nError = {
        key: 'recordConversation.futureDateError',
        fallback: 'Date cannot be in the future.',
      };
      setDateError(msg);
      nextErrors.push(msg);
    }

    if (channelSelection === null) {
      const msg: I18nError = {
        key: 'recordConversation.channelRequiredError',
        fallback: 'Channel Type must be selected.',
      };
      setChannelError(msg);
      nextErrors.push(msg);
    }

    // Lecturer Rule 1: Text Summary belum diisi -> Menolak penyimpanan dan menampilkan validasi pada field
    if (!summaryText) {
      const msg: I18nError = {
        key: 'recordConversation.summaryRequiredError',
        fallback: 'Text Summary is required.',
      };
      setSummaryError(msg);
      nextErrors.push(msg);
    } else {
      const words = summaryText.split(/\s+/).filter(Boolean);
      const overlongWord = words.find(w => w.length > MAX_WORD_CHARS);
      if (words.length > MAX_SUMMARY_WORDS) {
        const msg: I18nError = {
          key: 'recordConversation.summaryMaxWordsError',
          fallback: `Maximum of ${MAX_SUMMARY_WORDS} words reached. Cannot add more words.`,
          params: { maxWords: MAX_SUMMARY_WORDS },
        };
        setSummaryError(msg);
        nextErrors.push(msg);
      } else if (overlongWord) {
        const msg: I18nError = {
          key: 'recordConversation.summaryMaxWordCharsError',
          fallback: `A single word has reached the ${MAX_WORD_CHARS}-character limit. Press space to continue to a new word.`,
          params: { maxChars: MAX_WORD_CHARS },
        };
        setSummaryError(msg);
        nextErrors.push(msg);
      } else if (summaryText.length > MAX_SUMMARY_CHARS) {
        const msg: I18nError = {
          key: 'recordConversation.summaryMaxCharsError',
          fallback: `Text Summary exceeds the ${MAX_SUMMARY_CHARS}-character limit. Please shorten it.`,
          params: { maxChars: MAX_SUMMARY_CHARS },
        };
        setSummaryError(msg);
        nextErrors.push(msg);
      }
    }

    if (channelSelection === 'WhatsApp' && newUploadedFiles.some((f) => !isWhatsAppTxtFile(f))) {
      const msg: I18nError = {
        key: 'recordConversation.whatsappOnlyTxtError',
        fallback: 'WhatsApp channel only accepts .txt files. Please remove non-.txt attachments.',
      };
      setAttachmentError(msg);
      nextErrors.push(msg);
    } else if (attachmentError) {
      nextErrors.push({
        key: 'recordConversation.attachmentFixBeforeSaveError',
        fallback: 'There is an issue with your attachments. Please fix it before saving.',
      });
    }

    // Match customer from DB customerList
    let matchedCompany = customerList.find(c => {
      const optionStr = `${c.company_name} (${c.customer_code || 'CUST-001'})`;
      return optionStr === selectedAccount || c.company_name.toLowerCase() === selectedAccount.toLowerCase();
    });

    if (!matchedCompany && customerList.length > 0) {
      matchedCompany = customerList[0];
    }

    if (hasAccount && !matchedCompany) {
      nextErrors.push({
        key: 'recordConversation.customerNotFoundError',
        fallback: 'Could not find Customer account data from database.',
      });
    }

    let resolvedMeetingId: string | undefined;
    if (channelSelection === 'Meeting') {
      if (isLoadingCustomerMeetings) {
        nextErrors.push({
          key: 'recordConversation.checkingMeetingSchedule',
          fallback: 'Checking Meeting Schedule...',
        });
      } else if (customerMeetings.length === 0) {
        nextErrors.push({
          key: 'recordConversation.noMeetingScheduledError',
          fallback: 'No meeting is scheduled for this customer in Meeting Schedule. Create a meeting schedule first or choose WhatsApp.',
        });
      } else if (formattedDateIso) {
        const matchedMeetingOnDate =
          customerMeetings.find((m) => m.id === linkedMeetingId && doesMeetingOccurOnIsoDate(m, formattedDateIso)) ||
          customerMeetings.find((m) => doesMeetingOccurOnIsoDate(m, formattedDateIso));
        if (!matchedMeetingOnDate) {
          const msg: I18nError = {
            key: 'recordConversation.noMeetingOnDateError',
            fallback: 'No scheduled meeting found on this date in Meeting Schedule for this customer.',
          };
          setDateError(msg);
          nextErrors.push(msg);
        } else {
          resolvedMeetingId = matchedMeetingOnDate.id;
        }
      }
    }

    if (nextErrors.length > 0 || !formattedDateIso || !matchedCompany || !channelSelection) {
      setCreateFormErrors(nextErrors);
      return;
    }

    const formattedDateForDb = formattedDateIso;
    const rawJob = jobNumberInput.trim();

    setIsSubmittingNew(true);
    try {
      const res = await createApiConversation({
        customer_id: matchedCompany.company_list_id,
        meeting_id: channelSelection === 'Meeting' ? resolvedMeetingId : undefined,
        customer_code: matchedCompany.customer_code || undefined,
        job_number: rawJob ? rawJob.replace(/^#/, '') : undefined,
        channel_type: channelSelection,
        conversation_date: formattedDateForDb,
        summary: summaryText,
        need_assistance: createNeedAssistance,
        urgency_level: createNeedAssistance ? 'high_priority' : 'standard',
        sales_pic_name: activeUserName,
        uploaded_files: newUploadedFiles
      });

      if (!res.success || !res.data) {
        setCreateFormErrors([
          res.error
            ? { raw: res.error }
            : { key: 'recordConversation.saveConversationFailedError', fallback: 'Failed to save conversation to database.' },
        ]);
        setIsSubmittingNew(false);
        return;
      }

      await loadData();
      setCurrentPage(1);
      setRecordSummary('');
      setNewUploadedFiles([]);
      setJobNumberInput('');
      setLinkedMeetingId(null);
      setIsCreateModalOpen(false);
      setSuccessToast({
        title: t('recordConversation.toastSavedTitle', 'Record Conversation Saved'),
        subtitle: t('recordConversation.toastSavedSubtitle', 'Conversation data has been updated in the database'),
      });
    } catch (err: any) {
      console.error('Error creating conversation:', err);
      setCreateFormErrors([
        err?.message
          ? { raw: err.message }
          : { key: 'recordConversation.saveConversationFailedError', fallback: 'Failed to save conversation to database.' },
      ]);
    } finally {
      setIsSubmittingNew(false);
    }
  };

  // Save Edit Detail to Database
  const handleSaveDetail = async () => {
    if (!selectedConversation) return;
    setIsSavingDetail(true);
    setDetailSuccessMsg(null);
    try {
      const res = await updateApiConversation({
        id: selectedConversation.id,
        summary: editSummary.trim(),
        status: editStatus as any,
        document_urls: editAttachments.map(a => a.url),
        job_number: editJobNumbers.length > 0 ? editJobNumbers[0].replace(/^#/, '') : undefined
      });

      if (res.success) {
        setDetailSuccessMsg('Perubahan berhasil disimpan ke database');
        await loadData();
        setIsEditDetailMode(false);
        setSuccessToast({
          title: t('recordConversation.toastSavedTitle', 'Record Conversation Saved'),
          subtitle: t('recordConversation.toastSavedSubtitle', 'Conversation data has been updated in the database'),
        });
      } else {
        setActionError(`Gagal memperbarui percakapan: ${res.error}`);
      }
    } catch (err: any) {
      console.error('Error saving detail:', err);
      setActionError(`Gagal menyimpan: ${err?.message || err}`);
    } finally {
      setIsSavingDetail(false);
    }
  };

  // Only a manager may close a need-backup alert; the API enforces it too.
  const handleResolveBackup = async () => {
    if (!selectedConversation || !isManager || isResolvingBackup) return;
    setIsResolvingBackup(true);
    setDetailSuccessMsg(null);
    try {
      const response = await fetch('/api/record-conversation/alerts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: selectedConversation.id }),
      });
      const res = await response.json();
      if (res.success) {
        await loadData();
        setIsDetailModalOpen(false);
        setSuccessToast({
          title: t('recordConversation.toastSavedTitle', 'Record Conversation Saved'),
          subtitle: t('recordConversation.toastSavedSubtitle', 'Conversation data has been updated in the database'),
        });
      } else {
        setActionError(`Gagal menyelesaikan need backup: ${res.error}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Error resolving need backup:', err);
      setActionError(`Gagal menyelesaikan: ${message}`);
    } finally {
      setIsResolvingBackup(false);
    }
  };

  const todayIso = todayJakartaIso();
  const currentRecordDateIso = ddMmYyyyToIso(recordDate);
  const matchedMeetingsOnSelectedDate = currentRecordDateIso
    ? customerMeetings.filter((m) => doesMeetingOccurOnIsoDate(m, currentRecordDateIso))
    : [];
  const recordableMeetingChoices = customerMeetings
    .map((m) => ({
      meeting: m,
      dateIso: getLatestRecordableMeetingDateIso(m, todayIso),
    }))
    .filter((item): item is { meeting: ScheduledMeetingOption; dateIso: string } => Boolean(item.dateIso))
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  const isMeetingSubmitBlocked =
    channelSelection === 'Meeting' &&
    (isLoadingCustomerMeetings || customerMeetings.length === 0 || matchedMeetingsOnSelectedDate.length === 0);

  const validateDateInput = (ddMmYyyyValue: string, activeChannel: 'WhatsApp' | 'Meeting' | null) => {
    if (!ddMmYyyyValue.trim()) {
      setDateError(null);
      return;
    }
    if (ddMmYyyyValue.length === 10) {
      const parsedIso = ddMmYyyyToIso(ddMmYyyyValue);
      if (!parsedIso) {
        setDateError({
          key: 'recordConversation.invalidDateError',
          fallback: 'Invalid date. Use DD/MM/YYYY format.',
        });
        return;
      }
      if (parsedIso > todayJakartaIso()) {
        setDateError({
          key: 'recordConversation.futureDateError',
          fallback: 'Date cannot be in the future.',
        });
        return;
      }
      if (activeChannel === 'Meeting' && !isLoadingCustomerMeetings && customerMeetings.length > 0) {
        const matched = customerMeetings.find((m) => doesMeetingOccurOnIsoDate(m, parsedIso));
        if (!matched) {
          setDateError({
            key: 'recordConversation.noMeetingOnDateError',
            fallback: 'No scheduled meeting found on this date in Meeting Schedule for this customer.',
          });
          return;
        }
        setLinkedMeetingId(matched.id);
      }
    }
    setDateError(null);
  };

  return (
    <div className="w-full pb-10">
      {/* Save Record / Export PDF / Download Attachment Success Notification Toast */}
      {successToast && (
        <SuccessToast
          title={successToast.title}
          subtitle={successToast.subtitle}
          onClose={() => setSuccessToast(null)}
          closeTitle={t('recordConversation.clickToClose', 'Click to close')}
        />
      )}

      {/* Error toast — menggantikan alert() browser */}
      {actionError && (
        <div
          role="alert"
          onClick={() => setActionError(null)}
          className="fixed top-6 right-6 z-[100] bg-rose-50 text-rose-800 text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 animate-in slide-in-from-top-3 duration-200 cursor-pointer select-none border border-rose-200"
          title={t('recordConversation.clickToClose', 'Click to close')}
        >
          <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <AlertCircle size={14} />
          </div>
          <span className="max-w-xs">{actionError}</span>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setActionError(null);
            }}
            className="ml-1 text-rose-400 hover:text-rose-700 p-1 transition-colors"
            aria-label={t('recordConversation.clickToClose', 'Close')}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 1. PAGE HEADING */}
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-[#0f172a] tracking-tight">
          {t('nav.recordConversation', 'Record Conversation')}
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          {t('recordConversation.subtitle', 'Manage and view notes, meeting logs, and WhatsApp conversation history.')}
        </p>
      </div>

      {/* 2. TOP CONTROLS AND ACTION BAR CARD */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 sm:px-4 shadow-2xs flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 mb-6">
        {/* Search input */}
        <div className="relative w-full md:w-auto md:flex-1 min-w-0">
          <Search size={15} className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            maxLength={100}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={t('recordConversation.searchPlaceholder', 'Search by Company, Summary...')}
            className="h-10 w-full bg-[#f4f6fa] border border-slate-200/70 rounded-xl pl-8 sm:pl-9 pr-3 sm:pr-4 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-400 transition-colors"
          />
        </div>

        {/* Filters + Action Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full md:w-auto md:flex-nowrap">
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            {/* Channel Type Dropdown */}
            <div className="relative min-w-0 sm:shrink-0" ref={channelDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsChannelDropdownOpen(!isChannelDropdownOpen);
                  setIsDateDropdownOpen(false);
                }}
                className="h-10 w-full sm:w-auto justify-between bg-white border border-slate-200 rounded-xl px-2.5 sm:px-4 text-xs font-medium text-slate-700 flex items-center gap-1 sm:gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <span className="truncate">
                  {channelFilter === 'All Channel'
                    ? t('recordConversation.channelTypeLabel', 'Channel Type')
                    : `${t('recordConversation.channelCol', 'Channel')}: ${channelFilter}`}
                </span>
                <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${isChannelDropdownOpen ? 'rotate-180 text-blue-600' : ''}`} />
              </button>

              {isChannelDropdownOpen && (
                <div className="absolute top-full left-0 mt-1.5 w-44 max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1">
                  {['All Channel', 'Meeting', 'WhatsApp'].map(opt => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setChannelFilter(opt);
                        setCurrentPage(1);
                        setIsChannelDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${channelFilter === opt ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                      <span>{opt === 'All Channel' ? t('recordConversation.allChannel', 'All Channel') : opt}</span>
                      {channelFilter === opt && <Check size={13} className="text-blue-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Period Dropdown */}
            <div className="relative min-w-0 sm:shrink-0" ref={dateDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsDateDropdownOpen(!isDateDropdownOpen);
                  setIsChannelDropdownOpen(false);
                }}
                className="h-10 w-full sm:w-auto justify-between bg-white border border-slate-200 rounded-xl px-2.5 sm:px-4 text-xs font-medium text-slate-700 flex items-center gap-1 sm:gap-2 shadow-2xs cursor-pointer transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <span className="truncate">
                  {dateFilter === 'All Dates'
                    ? t('recordConversation.allPeriods', 'All Periods')
                    : dateFilter === 'Today'
                      ? t('common.today', 'Today')
                      : dateFilter === 'This Week'
                        ? t('recordConversation.thisWeek', 'This Week')
                        : dateFilter === 'This Month'
                          ? t('recordConversation.thisMonth', 'This Month')
                          : dateFilter}
                </span>
                <ChevronDown size={14} className={`text-slate-400 shrink-0 transition-transform ${isDateDropdownOpen ? 'rotate-180 text-blue-600' : ''}`} />
              </button>

              {isDateDropdownOpen && (
                <div className="absolute top-full right-0 sm:left-0 mt-1.5 w-40 max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 animate-in fade-in slide-in-from-top-1">
                  {[
                    { value: 'All Dates', label: t('recordConversation.allPeriods', 'All Periods') },
                    { value: 'Today', label: t('common.today', 'Today') },
                    { value: 'This Week', label: t('recordConversation.thisWeek', 'This Week') },
                    { value: 'This Month', label: t('recordConversation.thisMonth', 'This Month') },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setDateFilter(opt.value);
                        setCurrentPage(1);
                        setIsDateDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer ${dateFilter === opt.value ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                      <span>{opt.label}</span>
                      {dateFilter === opt.value && <Check size={13} className="text-blue-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: + Record Conversation Button */}
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="crm-btn h-10 w-full sm:w-auto justify-center rounded-xl bg-[#1565d8] px-3 sm:px-4 text-xs text-white hover:bg-[#1257bd] shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t('recordConversation.addButton', 'Record Conversation')}</span>
          </button>
        </div>
      </div>

      {/* 3. TABLE CARD */}
      <div className="bg-[#F5F7FF] rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="overflow-x-auto rounded-t-2xl">
          <table className="w-full text-center border-collapse min-w-[720px]">
            {/* TABLE HEADER */}
            <thead className="bg-[#F5F7FF] border-b border-slate-200/80">
              <tr>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[34%] first:rounded-tl-2xl">
                  {t('recordConversation.companyCol', 'Company')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[22%]">
                  {t('recordConversation.channelCol', 'Channel')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[22%]">
                  {t('recordConversation.dateCol', 'Date')}
                </th>
                <th className="py-4 px-6 text-sm font-bold text-slate-800 text-center tracking-normal w-[22%] last:rounded-tr-2xl">
                  {t('recordConversation.detailCol', 'Detail')}
                </th>
              </tr>
            </thead>

            {/* TABLE BODY */}
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`conv-skeleton-${idx}`} className="animate-pulse border-b border-slate-100">
                    <td className="py-4.5 px-6"><div className="h-4 bg-slate-200/70 rounded-md w-44 mx-auto" /></td>
                    <td className="py-4.5 px-6"><div className="h-6 bg-slate-200/70 rounded-full w-24 mx-auto" /></td>
                    <td className="py-4.5 px-6"><div className="h-4 bg-slate-200/70 rounded-md w-24 mx-auto" /></td>
                    <td className="py-4.5 px-6"><div className="h-4 bg-slate-200/70 rounded-md w-20 mx-auto" /></td>
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-center">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                        <Search size={20} />
                      </div>
                      <h4 className="text-sm font-bold text-slate-800">
                        {t('recordConversation.notFoundTitle', 'No Conversation Records Found')}
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        {t('recordConversation.notFoundSubtitle', 'No conversations saved in the database match your access or search filters.')}
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenCreateModal}
                        className="mt-3.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>{t('recordConversation.createNewButton', 'Create New Record Conversation')}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedRows.map((row, idx) => (
                  <tr
                    key={`${row.id || 'row'}-${idx}`}
                    className="hover:bg-blue-50/20 transition-colors"
                  >
                    {/* Company */}
                    <td className="py-4.5 px-6 text-center text-sm font-semibold text-slate-800 max-w-[280px] leading-snug">
                      {row.company}
                    </td>

                    {/* Channel Badge */}
                    <td className="py-4.5 px-6 text-center whitespace-nowrap">
                      {row.source.toLowerCase() === 'meeting' ? (
                        <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-[#f4e8ff] text-[#9333ea] border border-[#e9d5ff]">
                          <Video size={13} className="text-[#9333ea]" />
                          <span>Meeting</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-[#e6f9ed] text-[#16a34a] border border-[#bbf7d0]">
                          <MessageCircle size={13} className="text-[#16a34a]" />
                          <span>WhatsApp</span>
                        </span>
                      )}
                    </td>

                    {/* Date */}
                    <td className="py-4.5 px-6 text-center text-sm text-slate-700 whitespace-nowrap font-medium">
                      {row.date || '-'}
                    </td>

                    {/* Detail Link */}
                    <td className="py-4.5 px-6 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(row)}
                        className="text-[#2563eb] hover:text-blue-700 hover:underline font-semibold text-xs cursor-pointer transition-colors"
                      >
                        {t('common.seeMore', 'See more')}..
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 4. DYNAMIC PAGINATION FOOTER */}
        <div className="py-3 px-3 sm:px-6 bg-white border-t border-slate-100 rounded-b-2xl">
          <FigmaPagination
            total={filteredRows.length}
            page={validCurrentPage}
            perPage={pageSize}
            onPageChange={setCurrentPage}
            onPerPageChange={(newPerPage) => {
              setPageSize(newPerPage);
              setCurrentPage(1);
            }}
            itemLabel={t('common.customers', 'customers')}
          />
        </div>
      </div>

      {/* 5. "SEE MORE.." DETAIL MODAL */}
      {isDetailModalOpen && selectedConversation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[520px] overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header: Title & Subtitle */}
            <div className="px-4 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-slate-200/90 bg-white shrink-0">
              <h3 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight">
                {t('recordConversation.detailTitle', 'Detail Conversation')}
              </h3>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                {selectedConversation.company}
              </p>
            </div>

            {/* Body */}
            <div className="px-4 sm:px-7 py-5 overflow-y-auto space-y-5 flex-1 text-xs">
              {detailSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-xl font-semibold">
                  {detailSuccessMsg}
                </div>
              )}

              {/* 1. Company Card */}
              <div className="bg-[#f8fafc] border border-slate-200 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      {t('recordConversation.companyLabel', 'COMPANY')}
                    </span>
                    <h4 className="text-base font-bold text-[#0f172a] mt-1">
                      {selectedConversation.company}
                    </h4>
                  </div>

                  {selectedConversation.source.toLowerCase() === 'meeting' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-[#f4e8ff] text-[#9333ea] border border-[#e9d5ff] shrink-0">
                      <Video size={13} className="text-[#9333ea]" />
                      <span>Meeting</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-[#e6f9ed] text-[#16a34a] border border-[#bbf7d0] shrink-0">
                      <MessageCircle size={13} className="text-[#16a34a]" />
                      <span>WhatsApp</span>
                    </span>
                  )}
                </div>

                <div className="border-t border-slate-200 my-3" />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs">
                  <div>
                    <span className="text-xs text-slate-400 font-normal block">
                      {t('recordConversation.createdByLabel', 'Created by:')}
                    </span>
                    <span className="font-bold text-slate-800 text-xs block mt-0.5">
                      {selectedConversation.pic}
                      {selectedConversation.pic_role &&
                        selectedConversation.pic.toLowerCase() !== selectedConversation.pic_role.toLowerCase()
                        ? ` (${selectedConversation.pic_role})`
                        : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 font-normal block">
                      {t('recordConversation.dateOfConversationLabel', 'Date of Conversation:')}
                    </span>
                    <span className="font-bold text-slate-800 text-xs block mt-0.5">
                      {formatDateDisplay(selectedConversation.date) || '03/03/2026'}
                      {(selectedConversation.time || formatTimeWib(selectedConversation.created_at)) && (
                        <span className="font-semibold text-slate-500">
                          {`, ${selectedConversation.time || `${formatTimeWib(selectedConversation.created_at)} WIB`}`}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. SUMMARY */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {t('recordConversation.summaryLabel', 'SUMMARY')}
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words bg-[#f8fafc] border border-slate-200/90 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed font-medium">
                  {selectedConversation.summary || 'Discussed recent shipment delays. Customer requested schedule adjustment for container #2 and re-verification of documentation at Tanjung Priok Port.'}
                </div>
              </div>

              {/* 3. EVIDENCE ATTACHMENTS */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {t('recordConversation.attachmentsLabel', 'EVIDENCE ATTACHMENTS')} ({(selectedConversation.evidence_attachments || []).length})
                  </span>
                </div>

                {selectedConversation.evidence_attachments && selectedConversation.evidence_attachments.length > 0 ? (
                  selectedConversation.evidence_attachments.map((file) => (
                    <div
                      key={file.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-3 flex items-center justify-between shadow-2xs hover:border-slate-300 transition-colors mb-2"
                    >
                      <div className="flex items-center gap-3 truncate pr-2">
                        <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-100 text-red-500 flex items-center justify-center shrink-0">
                          <FileText size={18} />
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {file.name}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {file.size} • {t('recordConversation.attachmentDocSubtitle', 'Document Attachment')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadAttachment(file.url, file.name)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                          title={t('recordConversation.downloadDirect', 'Direct Download')}
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewModal({ isOpen: true, url: file.url, title: file.name })}
                          className="p-1.5 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                          title={t('recordConversation.viewLabel', 'Preview')}
                        >
                          <Eye size={16} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-[#f8fafc] border border-slate-200/90 rounded-2xl p-4 text-center">
                    <p className="text-xs font-medium text-slate-500">
                      {t('recordConversation.noAttachments', 'No file attachments')}
                    </p>
                  </div>
                )}
              </div>

              {/* 4. HISTORY NEED ASSISTANCE */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {t('recordConversation.historyAssistanceLabel', 'HISTORY NEED ASSISTANCE')}
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">
                    {t('recordConversation.recordsFoundCount', '{count} record found', {
                      count: selectedConversation.need_assistance ? 1 : 0,
                    })}
                  </span>
                </div>

                <div className="border border-slate-200/90 rounded-2xl divide-y divide-slate-100 bg-white overflow-hidden shadow-2xs">
                  {selectedConversation.need_assistance ? (
                    <div
                      onClick={() => {
                        setIsDetailModalOpen(false);
                        setIsManagerFeedbackModalOpen(true);
                        if (typeof window !== 'undefined' && selectedConversation?.id) {
                          window.dispatchEvent(
                            new CustomEvent('sales-notif-read', {
                              detail: { conversationId: selectedConversation.id },
                            })
                          );
                        }
                      }}
                      className="p-3.5 flex items-center justify-between bg-blue-50/20 hover:bg-blue-50/60 border-l-4 border-blue-600 transition-all cursor-pointer group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                          <FileText size={18} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h5 className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                              {t('recordConversation.issueDeliveryTitle', 'Delivery Address Issue')}
                            </h5>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {selectedConversation.company} · {selectedConversation.date || '10 Okt 2026'}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span className="bg-amber-50 text-amber-700 border border-amber-200/90 rounded-md px-2 py-0.5 text-[10px] font-bold">
                              {t('recordConversation.needAssistanceBadge', 'Need Assistance')}
                            </span>
                            <span className="bg-slate-100 text-slate-600 border border-slate-200 rounded-md px-2 py-0.5 text-[10px] font-medium">
                              {selectedConversation.alert_status === 'Reviewed'
                                ? t('recordConversation.handledByManager', 'Handled by Manager')
                                : selectedConversation.alert_status === 'In Progress'
                                  ? t('recordConversation.inProgressByManager', 'Being handled by Manager')
                                  : t('recordConversation.waitingManagerResponse', 'Waiting for Manager response')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <ChevronRight size={16} className="text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  ) : (
                    <div className="p-3.5 flex items-center justify-between bg-slate-50/50 opacity-70 cursor-not-allowed select-none">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                          <FileText size={18} />
                        </div>
                        <div>
                          <h5 className="text-xs font-bold text-slate-600">
                            {t('recordConversation.followUpTitle', 'Conversation report follow-up')}
                          </h5>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {selectedConversation.company} · {selectedConversation.date || '10 Okt 2026'}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span className="bg-slate-100 text-slate-600 border border-slate-200 rounded-md px-2 py-0.5 text-[10px] font-medium">
                              {t('recordConversation.noAssistanceNeeded', 'No assistance needed')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-2 py-1 rounded-md">
                        {t('recordConversation.noActionBadge', 'No Action')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-4 sm:px-7 py-4 bg-white border-t border-slate-100 shrink-0">
              {isManager && selectedConversation.need_assistance && selectedConversation.alert_status !== 'Reviewed' ? (
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsDetailModalOpen(false)}
                    className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer text-center"
                  >
                    {t('common.close', 'Close')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSummaryPdf(selectedConversation)}
                    className="flex flex-1 items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#2563eb] text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Download size={14} className="shrink-0" />
                    <span className="truncate">{t('recordConversation.exportPdfBtn', 'Export PDF')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResolveBackup}
                    disabled={isResolvingBackup}
                    className="flex flex-1 items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-[#2563eb] hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                  >
                    {isResolvingBackup ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <CheckCircle size={14} aria-hidden="true" />}
                    <span className="truncate">
                      {isResolvingBackup
                        ? t('recordConversation.resolvingBtn', 'Saving...')
                        : t('recordConversation.resolveBackupBtn', 'Resolve Need Backup')}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col-reverse sm:grid sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setIsDetailModalOpen(false)}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer text-center"
                  >
                    {t('common.close', 'Close')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSummaryPdf(selectedConversation)}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#2563eb] text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Download size={14} className="shrink-0" />
                    <span>{t('recordConversation.exportPdfBtn', 'Export PDF')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MANAGER RESPONSE & FEEDBACK (Exact Match to User Screenshot) */}
      {isManagerFeedbackModalOpen && selectedConversation && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) handleCloseManagerFeedbackModal(); }}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[480px] overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-slate-100 bg-white">
              <h3 className="text-lg font-bold text-[#1e293b] tracking-tight text-center sm:text-left">
                {t('recordConversation.managerFeedbackTitle', 'Manager Response & Feedback')}
              </h3>
            </div>

            {/* Content */}
            <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
              {/* Card 1: Topic Issue & Metadata */}
              <div className="bg-[#f8fafc] border border-slate-200/90 rounded-2xl p-4 space-y-3">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    {t('recordConversation.topicIssueLabel', 'TOPIC ISSUE')}
                  </span>
                  <h4 className="text-sm font-bold text-[#0f172a] mt-0.5">
                    {t('recordConversation.issueDeliveryTitle', 'Delivery Address Issue')}
                  </h4>
                </div>

                <div className="border-t border-slate-200/80 my-2.5" />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 text-xs block font-normal">
                      {t('recordConversation.customerLabel', 'Customer')}
                    </span>
                    <span className="font-bold text-[#0f172a] text-xs block mt-0.5">
                      {selectedConversation.company || 'PT Contoh Customer'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block font-normal">
                      {t('recordConversation.dateOfConversationLabel', 'Date of Conversation:')}
                    </span>
                    <span className="font-bold text-[#0f172a] text-xs block mt-0.5">
                      {formatDateDisplay(selectedConversation.date) || '03/03/2026'}
                      {(selectedConversation.time || formatTimeWib(selectedConversation.created_at)) && (
                        <span className="font-semibold text-slate-500">
                          {`, ${selectedConversation.time || `${formatTimeWib(selectedConversation.created_at)} WIB`}`}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 2: Resolution Status */}
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  {t('recordConversation.resolutionStatusLabel', 'RESOLUTION STATUS')}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedConversation.alert_status === 'Reviewed' ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#e6f9ed] text-[#16a34a] border border-[#bbf7d0]">
                        <span className="text-[10px]">●</span>
                        <span>{t('recordConversation.respondedBadge', 'Responded / Answered')}</span>
                      </span>
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#f1f5f9] text-slate-500">
                        {t('recordConversation.previousAwaitingBadge', 'Previous: Awaiting Response')}
                      </span>
                    </>
                  ) : selectedConversation.alert_status === 'In Progress' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                      <span className="text-[10px]">●</span>
                      <span>{t('recordConversation.inProgressByManager', 'Being handled by Manager')}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      <span className="text-[10px]">●</span>
                      <span>{t('recordConversation.waitingManagerResponse', 'Waiting for Manager response')}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Section 3: Manager Notes & Instructions */}
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  {t('recordConversation.managerNotesLabel', 'MANAGER NOTES & INSTRUCTIONS')}
                </span>
                <div className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words bg-[#f8fafc] border border-slate-200/90 rounded-2xl p-4 text-xs text-slate-700 leading-relaxed font-normal shadow-2xs">
                  {selectedConversation.manager_notes?.trim()
                    ? selectedConversation.manager_notes
                    : selectedConversation.alert_status === 'Reviewed'
                      ? t('recordConversation.noAdditionalNotes', 'Handled by Manager with no additional notes.')
                      : t('recordConversation.noManagerNotesYet', 'No response or notes from Manager yet.')}
                </div>
                {(selectedConversation.manager_name || selectedConversation.responded_at || selectedConversation.alert_status === 'Reviewed' || selectedConversation.alert_status === 'In Progress') && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                      <CheckCircle size={14} className="text-blue-600 shrink-0" />
                      <span>
                        {t('recordConversation.respondedByLabel', 'Responded by:')}{' '}
                        <strong className="text-slate-900 font-bold">
                          {selectedConversation.manager_name || 'Manager of Customer Success'}
                        </strong>
                        {selectedConversation.manager_role ? ` (${selectedConversation.manager_role})` : ''}
                      </span>
                    </div>
                    {selectedConversation.responded_at && (
                      <span className="text-slate-400 font-normal shrink-0">
                        {new Date(selectedConversation.responded_at).toLocaleString(
                          language === 'id' ? 'id-ID' : 'en-GB',
                          { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Button */}
            <div className="p-4 bg-white border-t border-slate-100">
              <button
                type="button"
                onClick={handleCloseManagerFeedbackModal}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer text-center"
              >
                {t('common.close', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. "+ RECORD CONVERSATION" CREATION MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/90 w-full max-w-[540px] overflow-hidden flex flex-col max-h-[94vh]">
            {/* Header with Title & Subtitle */}
            <div className="px-4 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-slate-200/90 bg-white shrink-0">
              <h3 className="text-lg sm:text-xl font-bold text-[#0f172a] tracking-tight">
                {t('recordConversation.modalCreateTitle', 'Record Conversation')}
              </h3>
              <p className="text-xs text-slate-500 font-normal mt-1">
                {t('recordConversation.modalCreateSubtitle', 'Log WhatsApp threads or meeting documents and declare assistance requirement.')}
              </p>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmitNewConversation} noValidate className="px-4 sm:px-7 py-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Validation Error Alert */}
              {createFormErrors.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600 flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1">
                  <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="font-medium leading-relaxed min-w-0">
                    {createFormErrors.length === 1 ? (
                      <span>{resolveErrorText(createFormErrors[0])}</span>
                    ) : (
                      <>
                        <p className="font-bold">
                          {t('recordConversation.multiFieldValidationPrefix', 'Please complete or fix the following fields:')}
                        </p>
                        <ul className="mt-1 list-disc list-inside space-y-0.5">
                          {createFormErrors.map((err, idx) => (
                            <li key={idx}>{resolveErrorText(err)}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Select Customer * */}
              <div className="relative" ref={accountDropdownRef}>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {t('recordConversation.selectCustomerLabel', 'Select Customer')}<span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsAccountDropdownOpen(!isAccountDropdownOpen)}
                  className="w-full bg-[#f8fafc] border border-slate-200 hover:border-slate-300 rounded-xl px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer"
                >
                  <span className="truncate">{selectedAccount || 'PT DSV Transport Indonesia (CUST-JKT-0941)'}</span>
                  <ChevronDown size={18} className={`text-slate-400 shrink-0 transition-transform ${isAccountDropdownOpen ? 'rotate-180 text-blue-600' : ''}`} />
                </button>

                {isAccountDropdownOpen && (
                  <div className="absolute top-full left-0 right-0 mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-2 animate-in fade-in slide-in-from-top-1 flex flex-col gap-1.5">
                    <div className="relative">
                      <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        maxLength={100}
                        value={customerSearchQuery}
                        onChange={(e) => setCustomerSearchQuery(e.target.value)}
                        placeholder={t('recordConversation.searchCustomerPlaceholder', 'Search customer / company...')}
                        className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 outline-none"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    <div className="overflow-y-auto max-h-40 space-y-0.5">
                      {accountOptions
                        .filter((acc) => acc.toLowerCase().includes(customerSearchQuery.toLowerCase().trim()))
                        .map((acc) => (
                          <button
                            key={acc}
                            type="button"
                            onClick={() => {
                              setSelectedAccount(acc);
                              setIsAccountDropdownOpen(false);
                              setLinkedMeetingId(null);
                              setDateError(null);
                              setCreateFormErrors([]);
                            }}
                            className={`w-full text-left px-3 py-2 text-xs font-semibold rounded-lg flex items-center justify-between transition-colors cursor-pointer ${selectedAccount === acc ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-700 hover:bg-slate-50'
                              }`}
                          >
                            <span className="truncate">{acc}</span>
                            {selectedAccount === acc && <Check size={14} className="text-blue-600 shrink-0" />}
                          </button>
                        ))}
                      {accountOptions.filter((acc) => acc.toLowerCase().includes(customerSearchQuery.toLowerCase().trim())).length === 0 && (
                        <div className="p-2 text-center text-xs text-slate-400">
                          {t('recordConversation.noMatchingCustomer', 'No customer matching')} &quot;{customerSearchQuery}&quot;
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Created by (Akun Login) */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {t('recordConversation.createdByFieldLabel', 'Created by')}
                </label>
                <div className="w-full bg-slate-100/80 border border-slate-200 rounded-xl px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                  <span className="truncate min-w-0 flex-1">
                    {activeUserName}
                    {activeUserRole && activeUserName.toLowerCase() !== activeUserRole.toLowerCase()
                      ? ` (${activeUserRole})`
                      : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 shrink-0">
                    <LockIcon size={11} />
                    <span>{t('recordConversation.loggedInAccountBadge', 'Logged-in Account')}</span>
                  </span>
                </div>
              </div>

              {/* Date * */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {t('recordConversation.dateFieldLabel', 'Date')} <span className="text-red-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    maxLength={10}
                    required
                    value={recordDate}
                    onChange={(e) => {
                      const formatted = formatWithSlashes(e.target.value);
                      setRecordDate(formatted);
                      validateDateInput(formatted, channelSelection);
                    }}
                    placeholder="DD/MM/YYYY"
                    className={`w-full bg-[#f8fafc] border rounded-xl pl-4 pr-10 py-3 text-xs font-semibold text-slate-800 outline-none shadow-2xs transition-colors placeholder:text-slate-400 ${dateError
                      ? 'border-red-500 bg-red-50/20 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                      : 'border-slate-200 focus:border-blue-500 focus:bg-white'
                      }`}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-7 h-7 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer">
                    <input
                      type="date"
                      value={currentRecordDateIso || ''}
                      max={todayIso}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val) {
                          const formatted = isoToDdMmYyyy(val);
                          setRecordDate(formatted);
                          validateDateInput(formatted, channelSelection);
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                      title={t('recordConversation.pickDateFromCalendar', 'Pick date from calendar')}
                    />
                    <Calendar size={16} className="text-blue-600 pointer-events-none" />
                  </div>
                </div>
                {dateError && (
                  <p className="mt-1.5 text-xs text-red-600 font-semibold flex items-center gap-1">
                    <AlertCircle size={13} className="shrink-0 text-red-500" />
                    <span>{resolveErrorText(dateError)}</span>
                  </p>
                )}
                {!dateError && channelSelection === 'WhatsApp' && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {t(
                      'recordConversation.whatsappDateHint',
                      "Flexible date: enter or pick the date matching the sales rep's WhatsApp chat."
                    )}
                  </p>
                )}
              </div>

              {/* Channel Type * */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {t('recordConversation.channelTypeField', 'Channel Type')}<span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div
                    onClick={() => handleChannelSelectionChange('WhatsApp')}
                    className={`rounded-xl py-3 px-4 flex items-center justify-between cursor-pointer transition-all ${channelSelection === 'WhatsApp'
                      ? 'border-2 border-[#3b82f6] bg-white shadow-xs'
                      : channelError
                        ? 'border border-red-400 bg-red-50/20 hover:bg-red-50/40'
                        : 'border border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                  >
                    <span className={`text-xs ${channelSelection === 'WhatsApp' ? 'font-bold text-[#2563eb]' : 'font-medium text-slate-700'}`}>
                      {t('recordConversation.whatsappOption', 'WhatsApp (.txt)')}
                    </span>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${channelSelection === 'WhatsApp' ? 'border-2 border-[#3b82f6]' : 'border border-slate-300'
                      }`}>
                      {channelSelection === 'WhatsApp' && <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />}
                    </div>
                  </div>

                  <div
                    onClick={() => handleChannelSelectionChange('Meeting')}
                    className={`rounded-xl py-3 px-4 flex items-center justify-between cursor-pointer transition-all ${channelSelection === 'Meeting'
                      ? 'border-2 border-[#3b82f6] bg-white shadow-xs'
                      : channelError
                        ? 'border border-red-400 bg-red-50/20 hover:bg-red-50/40'
                        : 'border border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <FileText size={15} className={channelSelection === 'Meeting' ? 'text-[#3b82f6]' : 'text-slate-400'} />
                      <span className={`text-xs ${channelSelection === 'Meeting' ? 'font-bold text-[#2563eb]' : 'font-medium text-slate-700'}`}>
                        {t('recordConversation.meetingOption', 'Meeting Document')}
                      </span>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${channelSelection === 'Meeting' ? 'border-2 border-[#3b82f6]' : 'border border-slate-300'
                      }`}>
                      {channelSelection === 'Meeting' && <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />}
                    </div>
                  </div>
                </div>
                {channelError && (
                  <p className="mt-1.5 text-xs text-red-600 font-semibold flex items-center gap-1 animate-in fade-in slide-in-from-top-1">
                    <AlertCircle size={13} className="shrink-0 text-red-500" />
                    <span>{resolveErrorText(channelError)}</span>
                  </p>
                )}

                {channelSelection === 'Meeting' && (
                  <div className="mt-2.5">
                    {isLoadingCustomerMeetings ? (
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] font-medium text-slate-600">
                        <Loader2 size={14} className="animate-spin text-blue-600 shrink-0" />
                        <span>{t('recordConversation.checkingMeetingSchedule', 'Checking Meeting Schedule...')}</span>
                      </div>
                    ) : customerMeetings.length === 0 ? (
                      <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] font-semibold text-rose-700 leading-relaxed">
                        <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'recordConversation.noMeetingScheduledError',
                            'No meeting is scheduled for this customer in Meeting Schedule. Create a meeting schedule first or choose WhatsApp.'
                          )}
                        </span>
                      </div>
                    ) : recordableMeetingChoices.length === 0 ? (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] font-semibold text-amber-800 leading-relaxed">
                        <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'recordConversation.futureMeetingOnlyNotice',
                            "This customer's scheduled meeting is on a future date and cannot be logged yet."
                          )}
                        </span>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-2">
                        <p className="text-[11px] font-bold text-slate-700">
                          {t('recordConversation.scheduledMeetingsAvailable', 'Scheduled Meeting dates (click to select):')}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {recordableMeetingChoices.map(({ meeting, dateIso }) => {
                            const displayDate = isoToDdMmYyyy(dateIso);
                            const timeRange = meeting.startTime
                              ? `${meeting.startTime.slice(0, 5)}${meeting.endTime ? `-${meeting.endTime.slice(0, 5)}` : ''}`
                              : '';
                            const isSelectedChip =
                              currentRecordDateIso === dateIso &&
                              (linkedMeetingId
                                ? linkedMeetingId === meeting.id
                                : matchedMeetingsOnSelectedDate.length === 1 && matchedMeetingsOnSelectedDate[0].id === meeting.id);
                            return (
                              <button
                                key={`${meeting.id}-${dateIso}`}
                                type="button"
                                onClick={() => {
                                  setRecordDate(displayDate);
                                  setLinkedMeetingId(meeting.id);
                                  setDateError(null);
                                  setCreateFormErrors([]);
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${isSelectedChip
                                  ? 'border-[#2563eb] bg-[#2563eb] text-white shadow-xs'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                                  }`}
                              >
                                {isSelectedChip && <Check size={12} className="shrink-0 stroke-[2.5]" />}
                                <span>{displayDate}{timeRange ? ` · ${timeRange}` : ''}</span>
                              </button>
                            );
                          })}
                        </div>
                        {currentRecordDateIso && matchedMeetingsOnSelectedDate.length === 0 && !dateError && (
                          <p className="text-[11px] font-semibold text-rose-600">
                            {t(
                              'recordConversation.noMeetingOnDateError',
                              'No scheduled meeting found on this date in Meeting Schedule for this customer.'
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Text Summary * (Lecturer Rules 1 & 2) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    {t('recordConversation.textSummaryLabel', 'Text Summary')}<span className="text-red-500">*</span>
                  </label>
                  <span className={`text-[11px] font-bold ${getWordCount(recordSummary) >= MAX_SUMMARY_WORDS ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
                    {t('recordConversation.wordLimitInfo', '{count} / {maxWords} words · max {maxChars} chars/word', {
                      count: getWordCount(recordSummary),
                      maxWords: MAX_SUMMARY_WORDS,
                      maxChars: MAX_WORD_CHARS,
                    })}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={recordSummary}
                  onKeyDown={(e) => handleKeyDownMaxWords(e, recordSummary, MAX_SUMMARY_WORDS, MAX_WORD_CHARS)}
                  maxLength={MAX_SUMMARY_CHARS}
                  onChange={(e) => {
                    const rawVal = e.target.value.slice(0, MAX_SUMMARY_CHARS);
                    const finalVal = sanitizeSummaryText(rawVal, MAX_SUMMARY_WORDS, MAX_WORD_CHARS);
                    setRecordSummary(finalVal);

                    const count = getWordCount(finalVal);
                    const words = finalVal.trim() ? finalVal.trim().split(/\s+/).filter(Boolean) : [];
                    const lastWord = words[words.length - 1] || '';

                    if (!finalVal.trim()) {
                      setSummaryError({
                        key: 'recordConversation.summaryRequiredError',
                        fallback: 'Text Summary is required.',
                      });
                    } else if (count >= MAX_SUMMARY_WORDS) {
                      setSummaryError({
                        key: 'recordConversation.summaryMaxWordsError',
                        fallback: `Maximum of ${MAX_SUMMARY_WORDS} words reached. Cannot add more words.`,
                        params: { maxWords: MAX_SUMMARY_WORDS },
                      });
                    } else if (!finalVal.endsWith(' ') && !finalVal.endsWith('\n') && lastWord.length >= MAX_WORD_CHARS) {
                      setSummaryError({
                        key: 'recordConversation.summaryMaxWordCharsError',
                        fallback: `A single word has reached the ${MAX_WORD_CHARS}-character limit. Press space to continue to a new word.`,
                        params: { maxChars: MAX_WORD_CHARS },
                      });
                    } else {
                      setSummaryError(null);
                    }
                  }}
                  placeholder={t('recordConversation.summaryPlaceholder', 'Discussion regarding container schedule...')}
                  className={`w-full bg-[#f8fafc] border rounded-xl p-3.5 text-xs font-normal text-slate-800 leading-relaxed outline-none shadow-2xs transition-colors resize-none placeholder:text-slate-400 ${summaryError
                    ? 'border-red-500 bg-red-50/20 focus:border-red-600 focus:ring-1 focus:ring-red-500'
                    : 'border-slate-200 focus:border-blue-500 focus:bg-white'
                    }`}
                />
                {summaryError && (
                  <p className="mt-1.5 text-xs text-red-600 font-semibold flex items-center gap-1 animate-in fade-in slide-in-from-top-1">
                    <AlertCircle size={13} className="shrink-0 text-red-500" />
                    <span>{resolveErrorText(summaryError)}</span>
                  </p>
                )}
              </div>

              {/* File (Opsional) (Lecturer Rules 3 & 4) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <label className="block text-xs font-bold text-slate-800">
                    {t('recordConversation.attachmentFieldLabel', 'Attachment File (Optional)')}
                    {newUploadedFiles.length > 0 && (
                      <span className="ml-1.5 text-[11px] font-semibold text-blue-600">
                        ({newUploadedFiles.length}/5)
                      </span>
                    )}
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {channelSelection === 'WhatsApp'
                      ? t('recordConversation.whatsappFormatHint', 'Only .txt • Max 5MB')
                      : channelSelection === 'Meeting'
                        ? t('recordConversation.meetingFormatHint', 'Documents / Images • Max 5MB')
                        : t('recordConversation.selectChannelFirstHint', 'Select channel first')}
                  </span>
                </div>
                <div
                  onClick={() => createFileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    handleCreateFileUpload(e.dataTransfer.files);
                  }}
                  className={`w-full border-2 border-dashed rounded-2xl p-5 bg-white flex flex-col items-center justify-center text-center cursor-pointer transition-all ${attachmentError
                    ? 'border-red-400 bg-red-50/20'
                    : isDraggingFile
                      ? 'border-blue-500 bg-blue-50/20'
                      : 'border-slate-300 hover:border-blue-400'
                    }`}
                >
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center mb-2 shadow-2xs ${attachmentError ? 'bg-red-100 text-red-600' : 'bg-blue-50 text-[#2563eb]'}`}>
                    <UploadCloud size={20} />
                  </div>
                  <p className="text-xs font-bold text-slate-800">
                    {channelSelection === 'WhatsApp'
                      ? t('recordConversation.uploadWhatsappTitle', 'Upload chat export .txt file (WhatsApp Only)')
                      : channelSelection === 'Meeting'
                        ? t('recordConversation.uploadMeetingTitle', 'Upload meeting notes & documents (.pdf, .docx, .xlsx, .png)')
                        : t('recordConversation.uploadSelectFirstTitle', 'Select channel type first to attach files')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('recordConversation.dragDropOrBrowse', 'Drag & drop files here, or')}{' '}
                    <span className="text-[#2563eb] font-semibold underline">
                      {t('recordConversation.browseFiles', 'Browse files')}
                    </span>
                  </p>
                  <div className={`mt-3 px-3 py-1 rounded-lg border text-[10px] font-semibold ${attachmentError ? 'border-red-200 bg-red-50 text-red-600' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                    {channelSelection === null
                      ? t('recordConversation.maxSizeSelectChannel', 'Max size: 5MB • Select channel type to view accepted formats')
                      : channelSelection === 'WhatsApp'
                        ? t('recordConversation.maxSizeWhatsappOnly', 'Max size: 5MB • Only .txt format supported')
                        : t('recordConversation.maxSizeAllFormats', 'Max size: 5MB • All file formats supported')}
                  </div>
                </div>
                <input
                  ref={createFileInputRef}
                  type="file"
                  multiple
                  accept={channelSelection === 'WhatsApp' ? '.txt,text/plain' : undefined}
                  onChange={(e) => handleCreateFileUpload(e.target.files)}
                  className="hidden"
                />

                {attachmentError && (
                  <p className="mt-2 text-xs text-red-600 font-semibold flex items-center gap-1 animate-in fade-in slide-in-from-top-1">
                    <AlertCircle size={13} className="shrink-0 text-red-500" />
                    <span>{resolveErrorText(attachmentError)}</span>
                  </p>
                )}

                {isUploadingFile && (
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-blue-600 font-medium bg-blue-50/70 border border-blue-100 rounded-lg px-2.5 py-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Loader2 size={14} className="animate-spin shrink-0" />
                      <span>{t('recordConversation.uploadingFiles', 'Uploading attachment...')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={cancelOngoingUploads}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      <X size={12} />
                      <span>{t('common.cancel', 'Cancel')}</span>
                    </button>
                  </div>
                )}

                {newUploadedFiles.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {newUploadedFiles.map((file, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                        <div className="flex items-center gap-2 truncate pr-2">
                          <FileText size={13} className="text-blue-600 shrink-0" />
                          <span className="truncate font-medium text-slate-700">{file.file_name}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">({file.file_size_kb || 12} KB)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNewUploadedFiles(prev => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 hover:text-red-700 cursor-pointer p-1"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Need Assistance * */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {t('recordConversation.needAssistanceField', 'Need Assistance')}<span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div
                    onClick={() => setCreateNeedAssistance(true)}
                    className={`rounded-xl py-3 px-4 flex items-center justify-between cursor-pointer transition-all ${createNeedAssistance === true
                      ? 'border-2 border-[#3b82f6] bg-white shadow-xs'
                      : 'border border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                  >
                    <span className={`text-xs ${createNeedAssistance === true ? 'font-bold text-[#2563eb]' : 'font-medium text-slate-700'}`}>
                      {t('recordConversation.yesLabel', 'Yes')}
                    </span>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${createNeedAssistance === true ? 'border-2 border-[#3b82f6]' : 'border border-slate-300'
                      }`}>
                      {createNeedAssistance === true && <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />}
                    </div>
                  </div>

                  <div
                    onClick={() => setCreateNeedAssistance(false)}
                    className={`rounded-xl py-3 px-4 flex items-center justify-between cursor-pointer transition-all ${createNeedAssistance === false
                      ? 'border-2 border-[#3b82f6] bg-white shadow-xs'
                      : 'border border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                  >
                    <span className={`text-xs ${createNeedAssistance === false ? 'font-bold text-[#2563eb]' : 'font-medium text-slate-700'}`}>
                      {t('recordConversation.noLabel', 'No')}
                    </span>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${createNeedAssistance === false ? 'border-2 border-[#3b82f6]' : 'border border-slate-300'
                      }`}>
                      {createNeedAssistance === false && <div className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-4 -mx-4 sm:-mx-7 -mb-5 px-4 sm:px-7 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="w-2 h-2 rounded-full bg-[#10b981] inline-block shrink-0" />
                  <span className="text-xs text-slate-400 font-medium leading-tight">
                    {t('recordConversation.autoSyncedFooter', 'Auto-synced with C-Track Timeline')}
                  </span>
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={handleCloseCreateModal}
                    className="h-10 w-full sm:w-auto sm:min-w-[136px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer bg-white whitespace-nowrap inline-flex items-center justify-center shrink-0"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingNew || isUploadingFile || isMeetingSubmitBlocked}
                    className="h-10 w-full sm:w-auto sm:min-w-[136px] px-4 rounded-xl bg-[#3b6ff5] hover:bg-[#2b5ce5] text-white text-xs font-bold shadow-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmittingNew ? <Loader2 size={14} className="animate-spin shrink-0" /> : null}
                    <span>{t('recordConversation.saveRecordBtn', 'Save Record')}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. PREVIEW MODAL */}
      {previewModal?.isOpen && (() => {
        const previewKind = getPreviewKind(previewModal.title, previewModal.url);
        const previewExt = getPreviewExt(previewModal.title, previewModal.url).toUpperCase() || 'FILE';
        const inlineUrl = getInlinePreviewUrl(previewModal.url, previewModal.title);
        return (
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setPreviewModal(null); }}
            className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
          >
            <div className="bg-white rounded-2xl shadow-2xl overflow-hidden max-w-2xl w-full flex flex-col">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                <span className="font-bold text-sm text-slate-800 truncate">{previewModal.title}</span>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-4 flex items-center justify-center min-h-[300px] bg-slate-50">
                {previewKind === 'image' && (
                  <img
                    src={inlineUrl}
                    alt={previewModal.title}
                    className="max-h-96 max-w-full rounded-lg border border-slate-200 bg-white object-contain"
                  />
                )}
                {previewKind === 'video' && (
                  <video
                    src={inlineUrl}
                    controls
                    preload="metadata"
                    className="w-full max-h-96 rounded-lg border border-slate-200 bg-black"
                  />
                )}
                {previewKind === 'audio' && (
                  <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 flex flex-col items-center gap-4 text-center shadow-2xs">
                    <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                      <FileText size={22} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 break-all">{previewModal.title}</p>
                    <audio src={inlineUrl} controls className="w-full" />
                  </div>
                )}
                {previewKind === 'text' && (
                  previewTextState.loading ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 size={16} className="animate-spin text-blue-600" />
                      <span>Memuat pratinjau...</span>
                    </div>
                  ) : previewTextState.error ? (
                    <div className="text-center space-y-2 max-w-sm">
                      <p className="text-xs font-semibold text-red-600">{previewTextState.error}</p>
                      <p className="text-[11px] text-slate-500">Gunakan tombol Download File di bawah untuk mengunduh berkas.</p>
                    </div>
                  ) : (
                    <pre className="w-full h-96 overflow-auto rounded-lg border border-slate-200 bg-white p-4 text-xs font-mono text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                      {previewTextState.content || '(File kosong)'}
                    </pre>
                  )
                )}
                {previewKind === 'pdf' && (
                  <iframe
                    src={inlineUrl}
                    className="w-full h-96 rounded-lg border border-slate-200 bg-white"
                    title={previewModal.title}
                  />
                )}
                {previewKind === 'unsupported' && (
                  <div className="max-w-sm w-full rounded-xl border border-slate-200 bg-white p-6 text-center space-y-2.5 shadow-2xs">
                    <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                      <FileText size={22} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 break-all">{previewModal.title}</p>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-600">
                      {previewExt}
                    </span>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Pratinjau langsung belum didukung browser untuk format berkas ini. Gunakan tombol Download File di bawah jika ingin mengunduh.
                    </p>
                  </div>
                )}
              </div>
              <div className="px-4 sm:px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(previewModal.url, previewModal.title)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                >
                  <Download size={14} />
                  <span>{t('recordConversation.downloadFileBtn', 'Download File')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common.close', 'Close')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
