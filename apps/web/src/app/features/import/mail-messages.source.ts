import { getPage } from '../../core/api';
import { serverSource } from '../../core/data-source';

export type Status =
  'imported' | 'duplicate' | 'password' | 'unrecognized' | 'skipped' | 'rejected' | 'failed';
export interface Message {
  id: number;
  sender: string;
  subject: string;
  sentAt: string | null;
  status: Status;
  reason: string;
  attachments: { name: string; kind: string }[];
}

/** Mails read from the mailbox, newest first, the main list of its screen. Call it while the component is created. */
export const messagesSource = () =>
  serverSource((query) => getPage<Message>(() => ({ url: 'mail/messages', query: query() })), {
    order: '-received',
    pageSize: 20,
    filters: { status: '' },
    address: true,
  });
