import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, Search, Sparkles, MailCheck, RefreshCw } from 'lucide-react';
import { auth, logOut, parseJsonResponse, resendVerificationEmail } from './lib/firebase.ts';
import {
  ensureUserProfile,
  listCreditTransactions,
  listPromptPresets,
  listUserCharacters,
  listUserGenerations,
  listUserProjects,
} from './lib/studioService.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthView } from './components/AuthView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GeneratorView } from './components/GeneratorView.tsx';
import { CreationsView } from './components/CreationsView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { CharactersView } from './components/CharactersView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { VideoPlayerModal } from './components/VideoPlayerModal.tsx';
import type {
  CharacterRecord,
  CreditTransactionRecord,
  GenerationRecord,
  HealthStatus,
  NavSection,
  ProjectRecord,
  PromptPresetRecord,
  UserProfile,
} from './types/studio.ts';

function StudioApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [generations, setGenerations] = useState<GenerationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [characters, setCharacters] = useState<CharacterRecord[]>([]);
  const [presets, setPresets] = useState<PromptPresetRecord[]>([]);
  const [transactions, setTransactions] = useState<CreditTransactionRecord[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [previewGeneration, setPreviewGeneration] = useState<GenerationRecord | null>(null);
  const [verificationNotice, setVerificationNotice] = useState('');

  const loadHealth = useCallback(async () => {
    try {
      const resp = await fetch('/api/health');
      if (resp.ok) {
        const data = await parseJsonResponse<HealthStatus>(resp, 'Unable to load studio status.');
        setHealth(data);
      }
    } catch {
      // ignore initial network hiccup
    }
  }, []);

  const refreshStudioData = useCallback(async (userArg?: User | null) => {
    const active = userArg ?? firebaseUser;
    if (!active || !active.emailVerified) return;

    const [prof, gens, projs, chars, pres, txs] = await Promise.all([
      ensureUserProfile(active),
      listUserGenerations(active.uid),
      listUserProjects(active.uid),
      listUserCharacters(active.uid),
      listPromptPresets(active.uid),
      listCreditTransactions(active.uid),
    ]);
    setProfile(prof);
    setGenerations(gens);
    setProjects(projs);
    setCharacters(chars);
    setPresets(pres);
    setTransactions(txs);
  }, [firebaseUser]);

  useEffect(() => {
    void loadHealth();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        await refreshStudioData(user);
      } else {
        setProfile(null);
        setGenerations([]);
        setProjects([]);
        setCharacters([]);
        setPresets([]);
        setTransactions([]);
      }
    });
    return unsub;
  }, [loadHealth, refreshStudioData]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090D] flex items-center justify-center text-sm text-[#A1A1AA]">
        Loading QLUEEN AI Studio...
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthView />;
  }

  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#09090D] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#181820] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3 text-[#EC4899]">
            <MailCheck className="w-5 h-5" />
            <h2 className="text-lg font-semibold text-white">Verify Your Email Address</h2>
          </div>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            A verification link was sent to <span className="text-white">{firebaseUser.email}</span>. Please click the link in your inbox, then refresh below to enter QLUEEN AI.
          </p>
          {verificationNotice && (
            <div className="text-xs text-emerald-300">{verificationNotice}</div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                if (auth.currentUser?.emailVerified) {
                  setFirebaseUser({ ...auth.currentUser });
                  await refreshStudioData(auth.currentUser);
                } else {
                  setVerificationNotice('Email not verified yet. Please check your inbox or spam folder.');
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#8B5CF6] text-xs font-semibold text-white cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                setVerificationNotice('Verification email resent.');
              }}
              className="px-4 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white cursor-pointer"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={() => void logOut()}
              className="px-4 py-2 rounded-xl bg-transparent text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const generatorInitialMode: 'text_to_video' | 'image_to_video' | 'video_to_video' =
    activeSection === 'image_to_video'
      ? 'image_to_video'
      : activeSection === 'video_to_video'
        ? 'video_to_video'
        : 'text_to_video';

  return (
    <div className="min-h-screen bg-[#09090D] text-white flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={(section) => {
          setActiveSection(section);
          if (section !== 'projects') {
            setSelectedProjectId(null);
          }
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        profile={profile}
        onSignOut={() => void logOut()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Studio Bar */}
        <header className="h-16 px-4 sm:px-8 border-b border-white/10 bg-[#09090D]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded-lg bg-[#181820] border border-white/10 inline-flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeSection !== 'creations' && e.target.value.trim().length > 0) {
                    setActiveSection('creations');
                  }
                }}
                placeholder="Search your creations..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/60 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('generator')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-xs font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Create Video
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              profile={profile}
              generations={generations}
              projects={projects}
              health={health}
              onNavigate={setActiveSection}
              onOpenProject={(projId) => {
                setSelectedProjectId(projId);
                setActiveSection('projects');
              }}
              onPreviewGeneration={setPreviewGeneration}
            />
          )}

          {(activeSection === 'generator' ||
            activeSection === 'image_to_video' ||
            activeSection === 'text_to_video' ||
            activeSection === 'video_to_video') && (
            <GeneratorView
              initialMode={generatorInitialMode}
              profile={profile}
              providers={health?.providers || []}
              projects={projects}
              characters={characters}
              presets={presets}
              generations={generations}
              onRefreshData={() => refreshStudioData()}
              onPreviewGeneration={setPreviewGeneration}
            />
          )}

          {activeSection === 'creations' && (
            <CreationsView
              generations={generations}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onPreview={setPreviewGeneration}
              onOpenProject={(projId) => {
                setSelectedProjectId(projId);
                setActiveSection('projects');
              }}
              onRefresh={() => refreshStudioData()}
              onGoToGenerator={() => setActiveSection('generator')}
            />
          )}

          {activeSection === 'projects' && (
            <ProjectsView
              profile={profile}
              projects={projects}
              characters={characters}
              providers={health?.providers || []}
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onRefreshData={() => refreshStudioData()}
              onPreviewGeneration={setPreviewGeneration}
            />
          )}

          {activeSection === 'characters' && (
            <CharactersView
              profile={profile}
              characters={characters}
              onRefreshData={() => refreshStudioData()}
              onUseInGenerator={() => setActiveSection('generator')}
            />
          )}

          {activeSection === 'history' && (
            <HistoryView
              profile={profile}
              generations={generations}
              onRefresh={() => refreshStudioData()}
              onPreview={setPreviewGeneration}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              profile={profile}
              transactions={transactions}
              health={health}
              onRefreshData={() => refreshStudioData()}
            />
          )}
        </main>
      </div>

      <VideoPlayerModal
        generation={previewGeneration}
        onClose={() => setPreviewGeneration(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
