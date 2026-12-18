import {
  LayoutDashboard,
  Sparkles,
  Image as ImageIcon,
  Type,
  Film,
  Library,
  FolderKanban,
  Users,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  LogOut,
  X,
} from 'lucide-react';
import { QlueenLogo } from './BrandLogo.tsx';
import type { NavSection, UserProfile } from '../types/studio.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  profile: UserProfile | null;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'generator', label: 'AI Video Generator', icon: Sparkles },
  { id: 'image_to_video', label: 'Image to Video', icon: ImageIcon },
  { id: 'text_to_video', label: 'Text to Video', icon: Type },
  { id: 'video_to_video', label: 'Video to Video', icon: Film },
  { id: 'creations', label: 'My Creations', icon: Library },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'characters', label: 'Character Studio', icon: Users },
  { id: 'history', label: 'Generation History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  profile,
  onSignOut,
}: SidebarProps) {
  const navContent = (
    <div className="h-full flex flex-col bg-[#111118] border-r border-white/10">
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
        >
          <QlueenLogo className="w-8 h-8 shrink-0" />
          {!collapsed && (
            <span className="text-base font-bold tracking-tight text-white font-display whitespace-nowrap">
              QLUEEN AI
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Studio Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-gradient-to-r from-[#8B5CF6]/20 to-[#EC4899]/10 text-white border border-[#8B5CF6]/40'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/5 border border-transparent'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#EC4899]' : ''}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-3 shrink-0">
        {!collapsed ? (
          <div className="p-3 rounded-xl bg-[#181820] border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>Available Credits</span>
              <Coins className="w-3.5 h-3.5 text-[#EC4899]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xl font-bold text-white tabular-nums font-display">
                {profile?.creditBalance ?? 0}
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelect('settings');
                  onCloseMobile();
                }}
                className="text-xs font-medium text-[#8B5CF6] hover:text-[#EC4899] transition-colors cursor-pointer"
              >
                Ledger
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onSelect('settings')}
            title={`Credits: ${profile?.creditBalance ?? 0}`}
            className="w-full py-2 rounded-xl bg-[#181820] border border-white/10 flex flex-col items-center gap-0.5 text-xs font-semibold tabular-nums text-white cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-[#EC4899]" />
            <span>{profile?.creditBalance ?? 0}</span>
          </button>
        )}

        <div className={`flex items-center gap-2.5 px-2 py-1.5 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#EC4899] flex items-center justify-center text-xs font-bold text-white shrink-0">
              {(profile?.name || 'Q').slice(0, 1).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{profile?.name || 'Creator'}</div>
                <div className="text-[11px] text-[#A1A1AA] truncate">
                  {profile?.role === 'admin' ? 'Administrator' : 'Studio Account'}
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
}
