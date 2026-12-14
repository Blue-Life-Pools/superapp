export type EstimateRecipientSource = 'HOME' | 'COMMERCIAL' | 'ESTIMATE_EMAILS' | 'APPROVED_BY';

export type EstimatePropertyContact = {
  isPrimary?: boolean;
  contact: { email: string | null; firstName?: string | null; lastName?: string | null };
};

export type EstimateDirectoryEntry = {
  propertyId: string;
  emails: string | null;
  comment: string;
  recipientNames?: Record<string, string>;
  recipientSources?: Record<string, EstimateRecipientSource>;
  updatedAt?: string;
};

export const estimateSourceLabel: Record<EstimateRecipientSource, string> = {
  HOME: 'Home',
  COMMERCIAL: 'Commercial',
  ESTIMATE_EMAILS: 'Estimate Emails',
  APPROVED_BY: 'Approved By',
};

export function estimateRecipients(directory: EstimateDirectoryEntry | null | undefined, contacts: EstimatePropertyContact[]) {
  const primary = (contacts.find(contact => contact.isPrimary) ?? contacts[0])?.contact;
  const primaryAddress = primary?.email?.trim() ?? '';
  const fallbackEmail = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(primaryAddress) ? primaryAddress : '';
  const emails = directory?.emails ?? fallbackEmail;
  const names = new Map(contacts.map(({ contact }) => [
    contact.email?.trim().toLowerCase(), [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim(),
  ]));
  const recipients = emails.split('\n').filter(Boolean).map(email => {
    const key = email.toLowerCase();
    return { email, name: directory?.recipientNames?.[key] ?? names.get(key) ?? '', source: directory?.recipientSources?.[key] };
  });
  return { emails, recipients, comment: directory?.comment ?? '' };
}
