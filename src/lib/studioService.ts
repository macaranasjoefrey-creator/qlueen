import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type AspectRatio,
  type CharacterRecord,
  type CharacterReferenceRecord,
  type CreditTransactionRecord,
  type GenerationMode,
  type GenerationRecord,
  type GenerationStatus,
  type ProjectRecord,
  type PromptPresetRecord,
  type ProviderId,
  type StoryboardClipRecord,
  type UploadedAssetRecord,
  type UserProfile,
  type VideoDuration,
  type VideoResolution,
} from '../types/studio.ts';

function generateId(prefix = ''): string {
  const raw = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function formatFirestoreTime(val: unknown): string {
  if (!val) return 'Just now';
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  if (val instanceof Date) {
    return val.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return 'Just now';
}

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (
        firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL &&
        firebaseUser.emailVerified &&
        existing.role !== 'admin'
      ) {
        await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
        return { ...existing, role: 'admin' };
      }
      return existing;
    }

    const txId = generateId('tx');
    const txRef = doc(db, 'creditTransactions', txId);
    const displayName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Creator').slice(0, 80);
    const profile: UserProfile = {
      uid: firebaseUser.uid,
      name: displayName,
      email: firebaseUser.email || '',
      role: 'user',
      accountStatus: 'active',
      creditBalance: 500,
      ...(firebaseUser.photoURL ? { avatarUrl: firebaseUser.photoURL.slice(0, 500) } : {}),
    };

    const batch = writeBatch(db);
    batch.set(userRef, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(txRef, {
      userId: firebaseUser.uid,
      amount: 500,
      transactionType: 'signup_bonus',
      description: 'Welcome studio credit grant',
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    if (firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL && firebaseUser.emailVerified) {
      await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
      profile.role = 'admin';
    }
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function updateUserName(uid: string, name: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: name.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordGenerationSubmission(params: {
  uid: string;
  currentBalance: number;
  generationId: string;
  providerTaskId: string;
  provider: ProviderId;
  mode: GenerationMode;
  title: string;
  prompt: string;
  negativePrompt?: string;
  characterDescription?: string;
  motionDescription?: string;
  cameraMovement?: string;
  lighting?: string;
  sceneDescription?: string;
  visualStyle?: string;
  duration: VideoDuration;
  aspectRatio: AspectRatio;
  resolution: VideoResolution;
  creativityLevel: number;
  motionStrength: number;
  creditCost: number;
  status: GenerationStatus;
  sourceAssetUrl?: string;
  projectId?: string;
  clipId?: string;
}): Promise<void> {
  const genRef = doc(db, 'generations', params.generationId);
  const txId = generateId('tx');
  const txRef = doc(db, 'creditTransactions', txId);
  const userRef = doc(db, 'users', params.uid);

  try {
    const batch = writeBatch(db);
    batch.set(genRef, {
      userId: params.uid,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.clipId ? { clipId: params.clipId } : {}),
      title: params.title.trim().slice(0, 140) || 'Untitled Generation',
      provider: params.provider,
      providerTaskId: params.providerTaskId,
      prompt: params.prompt.trim().slice(0, 3000),
      ...(params.negativePrompt ? { negativePrompt: params.negativePrompt.slice(0, 1000) } : {}),
      ...(params.characterDescription ? { characterDescription: params.characterDescription.slice(0, 1000) } : {}),
      ...(params.motionDescription ? { motionDescription: params.motionDescription.slice(0, 1000) } : {}),
      ...(params.cameraMovement ? { cameraMovement: params.cameraMovement.slice(0, 80) } : {}),
      ...(params.lighting ? { lighting: params.lighting.slice(0, 300) } : {}),
      ...(params.sceneDescription ? { sceneDescription: params.sceneDescription.slice(0, 1000) } : {}),
      ...(params.visualStyle ? { visualStyle: params.visualStyle.slice(0, 80) } : {}),
      generationType: params.mode,
      duration: params.duration,
      aspectRatio: params.aspectRatio,
      resolution: params.resolution,
      creativityLevel: params.creativityLevel,
      motionStrength: params.motionStrength,
      creditCost: params.creditCost,
      refunded: false,
      status: params.status,
      ...(params.sourceAssetUrl ? { sourceAssetUrl: params.sourceAssetUrl.slice(0, 1000) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(txRef, {
      userId: params.uid,
      amount: -params.creditCost,
      transactionType: 'generation_debit',
      description: `${params.mode.replaceAll('_', ' ')} (${params.duration}s, ${params.resolution})`,
      generationId: params.generationId,
      createdAt: serverTimestamp(),
    });

    batch.update(userRef, {
      creditBalance: Math.max(0, params.currentBalance - params.creditCost),
      lastTransactionId: txId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `generations/${params.generationId}`);
  }
}

export async function updateGenerationStatusDoc(
  generationId: string,
  updates: {
    status: GenerationStatus;
    outputUrl?: string;
    errorMessage?: string;
    completed?: boolean;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'generations', generationId), {
      status: updates.status,
      ...(updates.outputUrl ? { outputUrl: updates.outputUrl.slice(0, 1000) } : {}),
      ...(updates.errorMessage ? { errorMessage: updates.errorMessage.slice(0, 500) } : {}),
      ...(updates.completed ? { completedAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `generations/${generationId}`);
  }
}

export async function refundGenerationCredits(
  uid: string,
  currentBalance: number,
  generation: GenerationRecord,
): Promise<void> {
  if (generation.refunded || !['failed', 'cancelled'].includes(generation.status)) {
    return;
  }
  const txId = generateId('tx');
  const genRef = doc(db, 'generations', generation.id);
  const txRef = doc(db, 'creditTransactions', txId);
  const userRef = doc(db, 'users', uid);

  try {
    const batch = writeBatch(db);
    batch.update(genRef, {
      refunded: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(txRef, {
      userId: uid,
      amount: generation.creditCost,
      transactionType: 'refund',
      description: `Refund for ${generation.status} generation: ${generation.title.slice(0, 80)}`,
      generationId: generation.id,
      createdAt: serverTimestamp(),
    });
    batch.update(userRef, {
      creditBalance: currentBalance + generation.creditCost,
      lastTransactionId: txId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `generations/${generation.id}`);
  }
}

export async function renameGenerationDoc(generationId: string, title: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'generations', generationId), {
      title: title.trim().slice(0, 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `generations/${generationId}`);
  }
}

export async function deleteGenerationDoc(generationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'generations', generationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `generations/${generationId}`);
  }
}

export async function listUserGenerations(uid: string): Promise<GenerationRecord[]> {
  try {
    const q = query(
      collection(db, 'generations'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GenerationRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'generations');
  }
}

// Projects & Storyboard Clips
export async function listUserProjects(uid: string): Promise<ProjectRecord[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function createProjectDoc(uid: string, name: string, description: string): Promise<string> {
  const id = generateId('proj');
  try {
    await setDoc(doc(db, 'projects', id), {
      userId: uid,
      name: name.trim().slice(0, 120),
      description: description.trim().slice(0, 1000),
      clipCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${id}`);
  }
}

export async function updateProjectDoc(projectId: string, fields: Partial<Pick<ProjectRecord, 'name' | 'description' | 'thumbnailUrl' | 'clipCount'>>): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
  }
}

export async function deleteProjectDoc(projectId: string): Promise<void> {
  try {
    const clipsSnap = await getDocs(query(collection(db, 'projects', projectId, 'clips'), limit(100)));
    const batch = writeBatch(db);
    clipsSnap.docs.forEach((c) => batch.delete(c.ref));
    batch.delete(doc(db, 'projects', projectId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}`);
  }
}

export async function duplicateProjectDoc(uid: string, source: ProjectRecord): Promise<string> {
  const newId = await createProjectDoc(uid, `${source.name.slice(0, 100)} (Copy)`, source.description);
  try {
    const clipsSnap = await getDocs(
      query(collection(db, 'projects', source.id, 'clips'), orderBy('clipNumber', 'asc'), limit(100)),
    );
    if (!clipsSnap.empty) {
      const batch = writeBatch(db);
      clipsSnap.docs.forEach((c) => {
        const data = c.data() as StoryboardClipRecord;
        const newClipId = generateId('clip');
        batch.set(doc(db, 'projects', newId, 'clips', newClipId), {
          projectId: newId,
          userId: uid,
          clipNumber: data.clipNumber,
          title: data.title,
          prompt: data.prompt,
          ...(data.negativePrompt ? { negativePrompt: data.negativePrompt } : {}),
          ...(data.referenceImageUrl ? { referenceImageUrl: data.referenceImageUrl } : {}),
          ...(data.characterId ? { characterId: data.characterId } : {}),
          duration: data.duration,
          aspectRatio: data.aspectRatio,
          status: 'draft',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      batch.update(doc(db, 'projects', newId), {
        clipCount: clipsSnap.size,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${newId}/clips`);
  }
}

export async function listProjectClips(projectId: string): Promise<StoryboardClipRecord[]> {
  try {
    const q = query(
      collection(db, 'projects', projectId, 'clips'),
      orderBy('clipNumber', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoryboardClipRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `projects/${projectId}/clips`);
  }
}

export async function createStoryboardClip(params: {
  projectId: string;
  uid: string;
  clipNumber: number;
  title: string;
  prompt: string;
  duration: VideoDuration;
  aspectRatio: AspectRatio;
  referenceImageUrl?: string;
  characterId?: string;
}): Promise<string> {
  const clipId = generateId('clip');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'projects', params.projectId, 'clips', clipId), {
      projectId: params.projectId,
      userId: params.uid,
      clipNumber: params.clipNumber,
      title: params.title.trim().slice(0, 120),
      prompt: params.prompt.trim().slice(0, 3000),
      ...(params.referenceImageUrl ? { referenceImageUrl: params.referenceImageUrl } : {}),
      ...(params.characterId ? { characterId: params.characterId } : {}),
      duration: params.duration,
      aspectRatio: params.aspectRatio,
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'projects', params.projectId), {
      clipCount: params.clipNumber,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return clipId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${params.projectId}/clips/${clipId}`);
  }
}

export async function updateStoryboardClip(
  projectId: string,
  clipId: string,
  fields: Partial<
    Pick<
      StoryboardClipRecord,
      | 'clipNumber'
      | 'title'
      | 'prompt'
      | 'negativePrompt'
      | 'referenceImageUrl'
      | 'characterId'
      | 'duration'
      | 'aspectRatio'
      | 'status'
      | 'generationId'
      | 'outputUrl'
      | 'previousInteractionId'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', projectId, 'clips', clipId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}/clips/${clipId}`);
  }
}

export async function deleteStoryboardClip(projectId: string, clipId: string, remainingClips: StoryboardClipRecord[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'projects', projectId, 'clips', clipId));
    remainingClips.forEach((clip, idx) => {
      batch.update(doc(db, 'projects', projectId, 'clips', clip.id), {
        clipNumber: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    batch.update(doc(db, 'projects', projectId), {
      clipCount: remainingClips.length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}/clips/${clipId}`);
  }
}

export async function reorderStoryboardClips(projectId: string, orderedClips: StoryboardClipRecord[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    orderedClips.forEach((clip, idx) => {
      batch.update(doc(db, 'projects', projectId, 'clips', clip.id), {
        clipNumber: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}/clips`);
  }
}

// Characters & References
export async function listUserCharacters(uid: string): Promise<CharacterRecord[]> {
  try {
    const q = query(
      collection(db, 'characters'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'characters');
  }
}

export async function listCharacterReferences(characterId: string): Promise<CharacterReferenceRecord[]> {
  try {
    const q = query(
      collection(db, 'characters', characterId, 'references'),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterReferenceRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `characters/${characterId}/references`);
  }
}

export async function createCharacterProfile(params: {
  uid: string;
  name: string;
  description: string;
  styleNotes?: string;
  primaryImageUrl?: string;
}): Promise<string> {
  const id = generateId('char');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'characters', id), {
      userId: params.uid,
      name: params.name.trim().slice(0, 100),
      description: params.description.trim().slice(0, 1500),
      ...(params.styleNotes ? { styleNotes: params.styleNotes.trim().slice(0, 500) } : {}),
      ...(params.primaryImageUrl ? { primaryImageUrl: params.primaryImageUrl } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.primaryImageUrl) {
      const refId = generateId('cref');
      batch.set(doc(db, 'characters', id, 'references', refId), {
        characterId: id,
        userId: params.uid,
        imageUrl: params.primaryImageUrl,
        label: 'Primary portrait',
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `characters/${id}`);
  }
}

export async function addCharacterReferenceDoc(params: {
  characterId: string;
  uid: string;
  imageUrl: string;
  label?: string;
}): Promise<string> {
  const refId = generateId('cref');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'characters', params.characterId, 'references', refId), {
      characterId: params.characterId,
      userId: params.uid,
      imageUrl: params.imageUrl,
      ...(params.label ? { label: params.label.slice(0, 120) } : {}),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'characters', params.characterId), {
      primaryImageUrl: params.imageUrl,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return refId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `characters/${params.characterId}/references/${refId}`);
  }
}

export async function deleteCharacterReferenceDoc(characterId: string, refId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'characters', characterId, 'references', refId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `characters/${characterId}/references/${refId}`);
  }
}

export async function deleteCharacterProfile(characterId: string): Promise<void> {
  try {
    const refsSnap = await getDocs(query(collection(db, 'characters', characterId, 'references'), limit(30)));
    const batch = writeBatch(db);
    refsSnap.docs.forEach((r) => batch.delete(r.ref));
    batch.delete(doc(db, 'characters', characterId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `characters/${characterId}`);
  }
}

// Prompt Presets & Uploaded Assets & Credit Ledger
export async function listPromptPresets(uid: string): Promise<PromptPresetRecord[]> {
  try {
    const q = query(
      collection(db, 'promptPresets'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PromptPresetRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'promptPresets');
  }
}

export async function savePromptPresetDoc(uid: string, preset: Omit<PromptPresetRecord, 'id' | 'userId' | 'createdAt'>): Promise<string> {
  const id = generateId('preset');
  try {
    await setDoc(doc(db, 'promptPresets', id), {
      userId: uid,
      name: preset.name.trim().slice(0, 100),
      positivePrompt: preset.positivePrompt.trim().slice(0, 3000),
      ...(preset.negativePrompt ? { negativePrompt: preset.negativePrompt.slice(0, 1000) } : {}),
      ...(preset.characterDescription ? { characterDescription: preset.characterDescription.slice(0, 1000) } : {}),
      ...(preset.motionDescription ? { motionDescription: preset.motionDescription.slice(0, 1000) } : {}),
      ...(preset.cameraMovement ? { cameraMovement: preset.cameraMovement.slice(0, 80) } : {}),
      ...(preset.lighting ? { lighting: preset.lighting.slice(0, 300) } : {}),
      ...(preset.sceneDescription ? { sceneDescription: preset.sceneDescription.slice(0, 1000) } : {}),
      ...(preset.visualStyle ? { visualStyle: preset.visualStyle.slice(0, 80) } : {}),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `promptPresets/${id}`);
  }
}

export async function deletePromptPresetDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'promptPresets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promptPresets/${id}`);
  }
}

export async function saveUploadedAssetDoc(
  uid: string,
  asset: Omit<UploadedAssetRecord, 'id' | 'userId' | 'createdAt'>,
): Promise<string> {
  const id = generateId('asset');
  try {
    await setDoc(doc(db, 'uploadedAssets', id), {
      userId: uid,
      fileName: asset.fileName.slice(0, 200),
      fileType: asset.fileType,
      mimeType: asset.mimeType.slice(0, 80),
      fileSize: asset.fileSize,
      storageUrl: asset.storageUrl.slice(0, 1000),
      ...(asset.projectId ? { projectId: asset.projectId } : {}),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `uploadedAssets/${id}`);
  }
}

export async function listCreditTransactions(uid: string): Promise<CreditTransactionRecord[]> {
  try {
    const q = query(
      collection(db, 'creditTransactions'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CreditTransactionRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'creditTransactions');
  }
}

// Admin Dashboard Operations (guarded by firestore.rules isAdmin())
export async function adminListAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminListAllGenerations(): Promise<GenerationRecord[]> {
  try {
    const q = query(collection(db, 'generations'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GenerationRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'generations');
  }
}

export async function adminAdjustUserCredits(
  targetUser: UserProfile,
  delta: number,
  reason: string,
): Promise<void> {
  const newBalance = Math.max(0, targetUser.creditBalance + delta);
  const txId = generateId('tx');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      creditBalance: newBalance,
      lastTransactionId: txId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'creditTransactions', txId), {
      userId: targetUser.uid,
      amount: delta,
      transactionType: 'admin_adjustment',
      description: reason.trim().slice(0, 250) || 'Administrator credit adjustment',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${targetUser.uid}`);
  }
}

export async function adminSetAccountStatus(uid: string, accountStatus: 'active' | 'suspended'): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}
