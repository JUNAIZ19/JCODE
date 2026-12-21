import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { Chat, Community, Contact, StatusUpdate } from '../types/chat';

export const SAMPLE_AVATARS = {
  alice: '/src/assets/images/avatar_alice_whitman_1797525531969.jpg',
  maya: '/src/assets/images/avatar_maya_kasuma_1797525533703.jpg',
  jason: '/src/assets/images/avatar_jason_ballmer_1797525532205.jpg',
  mark: '/src/assets/images/avatar_mark_rogers_1797525535429.jpg',
  mountain: '/src/assets/images/media_mountain_trail_1797525535289.jpg',
  baking: '/src/assets/images/media_baking_club_1797525535475.jpg',
};

export const SAMPLE_PROFILES: Record<
  string,
  { uid: string; displayName: string; username: string; about: string; avatarUrl: string; phone: string }
> = {
  sample_alice: {
    uid: 'sample_alice',
    displayName: 'Alice Whitman',
    username: 'alice_w',
    about: 'Outdoors, photography & coffee',
    avatarUrl: SAMPLE_AVATARS.alice,
    phone: '+1 (415) 555-0142',
  },
  sample_maya: {
    uid: 'sample_maya',
    displayName: 'Maya Kasuma',
    username: 'maya_k',
    about: 'Product designer in San Francisco',
    avatarUrl: SAMPLE_AVATARS.maya,
    phone: '+1 (415) 555-0188',
  },
  sample_jason: {
    uid: 'sample_jason',
    displayName: 'Jason Ballmer',
    username: 'jason_b',
    about: 'Building things & cycling',
    avatarUrl: SAMPLE_AVATARS.jason,
    phone: '+1 (415) 555-0194',
  },
  sample_mark: {
    uid: 'sample_mark',
    displayName: 'Mark Rogers',
    username: 'mark_r',
    about: 'Available',
    avatarUrl: SAMPLE_AVATARS.mark,
    phone: '+1 (415) 555-0163',
  },
};

export function isSampleId(id?: string): boolean {
  return typeof id === 'string' && id.startsWith('sample_');
}

export function isSampleDemoChat(
  chat: Pick<Chat, 'id' | 'createdBy' | 'participantIds'>,
  currentUid: string
): boolean {
  if (chat.createdBy !== currentUid) return false;
  const others = (chat.participantIds || []).filter((id) => id !== currentUid);
  if (others.length === 0) return false;
  return others.every((id) => isSampleId(id));
}

const SAMPLE_LEGACY_SIGNATURES = new Set([
  'alice_w|alice whitman|+1 (415) 555-0142',
  'maya_k|maya kasuma|+1 (415) 555-0188',
  'jason_b|jason ballmer|+1 (415) 555-0194',
  'mark_r|mark rogers|+1 (415) 555-0163',
]);

export function isSampleDemoContact(
  contact: Pick<Contact, 'id' | 'contactUid'> &
    Partial<Pick<Contact, 'username' | 'displayName' | 'phone' | 'email'>>
): boolean {
  if (isSampleId(contact.id) || isSampleId(contact.contactUid)) return true;
  if (contact.email && contact.email.trim()) return false;
  const sig = `${(contact.username || '').trim().toLowerCase()}|${(contact.displayName || '').trim().toLowerCase()}|${(contact.phone || '').trim()}`;
  return SAMPLE_LEGACY_SIGNATURES.has(sig);
}

export function isSampleDemoStatus(
  status: Pick<StatusUpdate, 'ownerId' | 'authorId'>,
  currentUid: string
): boolean {
  return status.ownerId === currentUid && isSampleId(status.authorId);
}

export function isSampleDemoCommunity(
  community: Pick<Community, 'id' | 'createdBy' | 'memberIds'>,
  currentUid: string
): boolean {
  if (community.createdBy !== currentUid) return false;
  const others = (community.memberIds || []).filter((id) => id !== currentUid);
  return others.length > 0 && others.every((id) => isSampleId(id));
}

/**
 * Demo/AI chat seeding is disabled. Existing sample records are cleaned up
 * automatically by cleanupSampleDemoData.
 */
export async function seedDemoWorkspace(): Promise<void> {
  return;
}

/**
 * Removes all auto-seeded sample/AI chats, contacts, statuses, and communities
 * owned by the signed-in user while leaving real user conversations untouched.
 */
export async function cleanupSampleDemoData(uid: string): Promise<{ deletedChatIds: string[] }> {
  const [chatsSnap, contactsSnap, statusesSnap, commsSnap] = await Promise.all([
    getDocs(query(collection(db, 'chats'), where('participantIds', 'array-contains', uid), limit(100))),
    getDocs(query(collection(db, 'users', uid, 'contacts'), limit(200))),
    getDocs(query(collection(db, 'statuses'), where('ownerId', '==', uid), limit(50))),
    getDocs(query(collection(db, 'communities'), where('memberIds', 'array-contains', uid), limit(30))),
  ]);

  const sampleChatIds: string[] = [];
  const batch = writeBatch(db);
  let writeCount = 0;

  chatsSnap.forEach((docSnap) => {
    const chat = docSnap.data() as Chat;
    if (isSampleDemoChat(chat, uid)) {
      sampleChatIds.push(chat.id);
      batch.delete(doc(db, 'chats', chat.id));
      writeCount += 1;
    }
  });

  contactsSnap.forEach((docSnap) => {
    const contact = docSnap.data() as Contact;
    if (isSampleDemoContact(contact)) {
      batch.delete(doc(db, 'users', uid, 'contacts', contact.id));
      writeCount += 1;
    }
  });

  statusesSnap.forEach((docSnap) => {
    const st = docSnap.data() as StatusUpdate;
    if (isSampleDemoStatus(st, uid)) {
      batch.delete(doc(db, 'statuses', st.id));
      writeCount += 1;
    }
  });

  commsSnap.forEach((docSnap) => {
    const comm = docSnap.data() as Community;
    if (isSampleDemoCommunity(comm, uid)) {
      batch.delete(doc(db, 'communities', comm.id));
      writeCount += 1;
    }
  });

  if (writeCount === 0) {
    return { deletedChatIds: [] };
  }

  // Mark private doc as seeded so nothing ever tries to recreate demo data
  batch.update(doc(db, 'users', uid, 'private', 'account'), {
    seededDemo: true,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return { deletedChatIds: sampleChatIds };
}

/**
 * Allows the workspace admin to permanently purge remaining sample_ contact
 * documents across all user accounts without touching any real contacts.
 */
export async function purgeAdminSampleContacts(contacts: Contact[]): Promise<void> {
  const targets = contacts.filter((c) => c.ownerId && isSampleId(c.id));
  if (targets.length === 0) return;

  const chunkSize = 400;
  for (let i = 0; i < targets.length; i += chunkSize) {
    const batch = writeBatch(db);
    targets.slice(i, i + chunkSize).forEach((c) => {
      batch.delete(doc(db, 'users', c.ownerId, 'contacts', c.id));
    });
    await batch.commit();
  }
}
