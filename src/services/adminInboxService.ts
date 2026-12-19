import { apiClient } from '@/config/axios';
import { logAttachmentDiagnostic } from '@/utils/adminDiagnostics';

export type Attachment = { id: string; kind: string; filename: string; mimeType: string; byteSize?: number; status: string; error?: string; voice?: boolean };
export type Conversation = { id: number; waId: string; customerName?: string; status: string; version: number; assignedToId?: number;
  lastInboundAt?: string; lastMessageAt: string; windowOpen: boolean; unreadCount?: number;
  assignedTo?: { id: number; firstName: string; lastName: string }; user?: { id: number; firstName: string; lastName: string; role: string };
  messages?: { text?: string; kind: string; direction: string; source: string }[] };
export type Message = { id: number; conversationId: number; kind: string; direction: string; text?: string; status: string; error?: string; source: string;
  providerMessageId?: string; replyToProviderId?: string; occurredAt: string; sender?: { firstName: string; lastName: string };
  payload: any; attachments: Attachment[]; delivery?: { status: string; errorCode?: string; errorMessage?: string; sentAt?: string; deliveredAt?: string; readAt?: string; playedAt?: string } };
export type Template = { name: string; language: string; category: string; body: string; bodyVariables: string[]; headerVariables: string[];
  headerFormat?: string; headerText: string; buttons: { index: number; text: string; url: string }[]; supported: boolean };
const root = '/api/v2/admin/whatsapp';
const get = async (path: string, params?: object, signal?: AbortSignal) => {
  const data = (await apiClient.get(root + path, { params, signal })).data.data;
  if (data.attachment) logAttachmentDiagnostic(data.attachment);
  for (const message of data.items || []) for (const attachment of message.attachments || []) logAttachmentDiagnostic(attachment);
  return data;
};
export const adminInboxService = {
  access: () => get('/access'),
  admins: () => get('/admins'),
  templates: () => get('/templates'),
  list: (params: object, signal?: AbortSignal) => get('/conversations', params, signal),
  history: (id: number, params?: object, signal?: AbortSignal) => get(`/conversations/${id}/messages`, params, signal),
  create: (data: object) => apiClient.post(root + '/conversations', data).then(result => result.data.data),
  update: (id: number, data: object) => apiClient.patch(`${root}/conversations/${id}`, data),
  read: (id: number, upToId: number) => apiClient.post(`${root}/conversations/${id}/read`, { upToId }),
  send: (id: number, data: object) => apiClient.post(`${root}/conversations/${id}/messages`, data),
  retryMessage: (id: number, confirmDuplicateRisk: boolean) => apiClient.post(`${root}/messages/${id}/retry`, { confirmDuplicateRisk }),
  upload: async (id: number, file: File, kind: string, recording: boolean, progress: (value: number) => void, signal: AbortSignal) => {
    const data = new FormData(); data.append('file', file); data.append('kind', kind); data.append('recording', String(recording));
    return (await apiClient.post(`${root}/conversations/${id}/attachments`, data, { headers: { 'Content-Type': 'multipart/form-data' }, signal,
      onUploadProgress: event => progress(event.total ? Math.round(event.loaded / event.total * 100) : 0) })).data.data.attachment as Attachment;
  },
  attachment: (id: string) => get(`/attachments/${id}`).then(result => result.attachment as Attachment),
  accessAttachment: (id: string) => get(`/attachments/${id}/access`),
  retryAttachment: (id: string) => apiClient.post(`${root}/attachments/${id}/retry`),
};
