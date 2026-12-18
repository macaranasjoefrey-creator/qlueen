import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2, Upload, Users, Image as ImageIcon, AlertCircle } from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase.ts';
import {
  addCharacterReferenceDoc,
  createCharacterProfile,
  deleteCharacterProfile,
  deleteCharacterReferenceDoc,
  formatFirestoreTime,
  listCharacterReferences,
} from '../lib/studioService.ts';
import type { CharacterRecord, CharacterReferenceRecord, UserProfile } from '../types/studio.ts';

interface CharactersViewProps {
  profile: UserProfile | null;
  characters: CharacterRecord[];
  onRefreshData: () => Promise<void>;
  onUseInGenerator: () => void;
}

export function CharactersView({
  profile,
  characters,
  onRefreshData,
  onUseInGenerator,
}: CharactersViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [styleNotes, setStyleNotes] = useState('');
  const [primaryImageUrl, setPrimaryImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [references, setReferences] = useState<CharacterReferenceRecord[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addRefInputRef = useRef<HTMLInputElement | null>(null);

  const selectedCharacter = characters.find((c) => c.id === selectedCharId) || null;

  useEffect(() => {
    if (!selectedCharId) {
      setReferences([]);
      return;
    }
    void listCharacterReferences(selectedCharId).then(setReferences);
  }, [selectedCharId]);

  const uploadImage = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const resp = await authFetch('/api/assets/upload', { method: 'POST', body: formData });
    const data = await parseJsonResponse<{ storageUrl?: string; error?: string }>(resp, 'Unable to upload this image.');
    if (!resp.ok || !data.storageUrl) {
      throw new Error(data.error || 'Unable to upload this image.');
    }
    return data.storageUrl;
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !name.trim() || !description.trim()) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const id = await createCharacterProfile({
        uid: profile.uid,
        name,
        description,
        styleNotes,
        primaryImageUrl: primaryImageUrl || undefined,
      });
      setName('');
      setDescription('');
      setStyleNotes('');
      setPrimaryImageUrl('');
      await onRefreshData();
      setSelectedCharId(id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save character profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Character Studio</h1>
        <p className="text-sm text-[#A1A1AA]">
          Build reusable character profiles and reference sheets for multi-clip projects.
        </p>
      </div>

      <div className="p-3.5 rounded-xl bg-[#181820] border border-white/10 text-xs text-[#A1A1AA]">
        Character consistency depends on the capabilities of the connected video-generation provider and is applied as visual guidance during submission.
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleCreate} className="lg:col-span-5 p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-4">
          <h2 className="text-sm font-semibold text-white">New Character Profile</h2>

          <div className="space-y-1.5">
            <label htmlFor="char-name" className="block text-xs font-medium text-[#A1A1AA]">
              Character Name
            </label>
            <input
              id="char-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Kaelen Vance"
              className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="char-desc" className="block text-xs font-medium text-[#A1A1AA]">
              Character Description
            </label>
            <textarea
              id="char-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Silver windswept hair, obsidian trench coat, amber eyes..."
              className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="char-style" className="block text-xs font-medium text-[#A1A1AA]">
              Style Notes (Optional)
            </label>
            <input
              id="char-style"
              type="text"
              value={styleNotes}
              onChange={(e) => setStyleNotes(e.target.value)}
              placeholder="Cel-shaded cinematic lighting, crisp linework"
              className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#A1A1AA]">Primary Reference Image</div>
            {primaryImageUrl ? (
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111118] border border-white/10">
                <img
                  src={primaryImageUrl}
                  alt="Primary character reference"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPrimaryImageUrl('')}
                  className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl bg-[#111118] border border-dashed border-white/20 hover:border-[#8B5CF6] text-xs text-[#A1A1AA] hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload Reference Image (PNG/JPG/WEBP)'}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setUploading(true);
                setErrorMsg('');
                try {
                  const url = await uploadImage(file);
                  setPrimaryImageUrl(url);
                } catch (err: unknown) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to upload this image.');
                } finally {
                  setUploading(false);
                }
              }}
              className="hidden"
            />
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving Character...' : 'Save Character Profile'}
          </button>
        </form>

        {/* Character Roster & References */}
        <div className="lg:col-span-7 space-y-4">
          {characters.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#181820] border border-white/10 text-center space-y-2">
              <Users className="w-8 h-8 text-[#A1A1AA] mx-auto" />
              <div className="text-sm font-semibold text-white">No character profiles yet</div>
              <p className="text-xs text-[#A1A1AA]">
                Save character appearances and reference portraits on the left to reuse them in the generator.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {characters.map((char) => {
                const isSelected = selectedCharId === char.id;
                return (
                  <div
                    key={char.id}
                    className={`p-5 rounded-2xl bg-[#181820] border transition-colors space-y-4 ${
                      isSelected ? 'border-[#8B5CF6]' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl bg-[#111118] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                          {char.primaryImageUrl ? (
                            <img
                              src={char.primaryImageUrl}
                              alt={char.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-[#A1A1AA]" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base font-semibold text-white truncate">{char.name}</h3>
                          <p className="text-xs text-[#A1A1AA]">{char.description}</p>
                          <div className="text-[11px] text-[#A1A1AA]">
                            Created {formatFirestoreTime(char.createdAt)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedCharId(isSelected ? null : char.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-xs text-white cursor-pointer"
                        >
                          {isSelected ? 'Hide Refs' : 'References'}
                        </button>
                        <button
                          type="button"
                          onClick={onUseInGenerator}
                          className="px-3 py-1.5 rounded-lg bg-[#8B5CF6] text-xs font-medium text-white cursor-pointer"
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${char.name}`}
                          onClick={async () => {
                            await deleteCharacterProfile(char.id);
                            if (isSelected) setSelectedCharId(null);
                            await onRefreshData();
                          }}
                          className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isSelected && selectedCharacter && (
                      <div className="pt-4 border-t border-white/10 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-white">Reference Sheet Images</span>
                          <button
                            type="button"
                            onClick={() => addRefInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-xs text-white cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Reference
                          </button>
                          <input
                            ref={addRefInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file || !profile) return;
                              try {
                                const url = await uploadImage(file);
                                await addCharacterReferenceDoc({
                                  characterId: selectedCharacter.id,
                                  uid: profile.uid,
                                  imageUrl: url,
                                  label: file.name,
                                });
                                const list = await listCharacterReferences(selectedCharacter.id);
                                setReferences(list);
                                await onRefreshData();
                              } catch (err: unknown) {
                                setErrorMsg(err instanceof Error ? err.message : 'Unable to add reference.');
                              }
                            }}
                            className="hidden"
                          />
                        </div>

                        {references.length === 0 ? (
                          <p className="text-xs text-[#A1A1AA]">No additional reference images uploaded yet.</p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {references.map((ref) => (
                              <div key={ref.id} className="relative rounded-xl overflow-hidden bg-[#111118] border border-white/10 aspect-square">
                                <img
                                  src={ref.imageUrl}
                                  alt={ref.label || 'Character reference'}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  aria-label="Remove reference image"
                                  onClick={async () => {
                                    await deleteCharacterReferenceDoc(selectedCharacter.id, ref.id);
                                    setReferences((prev) => prev.filter((r) => r.id !== ref.id));
                                  }}
                                  className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 text-rose-300 hover:text-white cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
