import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, FileText, BookOpen, Users, Tag, Link2,
  FileCode, Image, BarChart2, Megaphone, Palette, MapPin,
  TrendingUp, Settings, ClipboardList, LogOut, ExternalLink,
  X, Shield, ShieldCheck, Building2, GraduationCap, Navigation, Briefcase, Inbox, Mail, Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { P } from "@/config/permissions";
import { flagOn } from "@/config/featureFlags";
import { SITE } from "@/config/site";
import { useMobileNav } from "@/contexts/MobileNavContext";
import { useNewMessageCount } from "@/hooks/useNewMessageCount";
import { BUILD_INFO, formatBuildTime, buildSyncLabel } from "@/config/buildInfo";

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  permissions?: string[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
  permissions?: string[];
}

const ICON_SIZE = 15;

/**
 * The nav filter, as pure functions of (the signed-in permission slugs, the entry).
 *
 * Exported so the per-role behaviour of the whole rail is a unit test rather than something a
 * human has to click through four accounts to confirm — see Sidebar.nav.test.ts. The rules are
 * the ones the component has always applied, unchanged:
 *   • an item or group with no `permissions` (or an empty list) is visible to everyone;
 *   • otherwise the viewer needs ANY ONE of the listed slugs (`some`, not `every`);
 *   • a group whose items are all filtered out is not rendered at all (the component drops it).
 */
export function canSeeItemWith(permissions: string[], item: NavItem): boolean {
  if (!item.permissions || item.permissions.length === 0) return true;
  return item.permissions.some((p) => permissions.includes(p));
}

export function canSeeGroupWith(permissions: string[], group: NavGroup): boolean {
  if (!group.permissions || group.permissions.length === 0) return true;
  return group.permissions.some((p) => permissions.includes(p));
}

/** The rail as rendered: groups whose items survive the filter, in order. */
export function visibleNavGroups(permissions: string[]): NavGroup[] {
  return NAV_GROUPS
    .filter((group) => canSeeGroupWith(permissions, group))
    .map((group) => ({ ...group, items: group.items.filter((item) => canSeeItemWith(permissions, item)) }))
    .filter((group) => group.items.length > 0);
}

// Exported for the nav tests; the component reads it exactly as before.
export const NAV_GROUPS: NavGroup[] = [
  {
    // R-6 (batch 22 finding, batch 23 item 7): the signal "Work queue" at /bulletin is
    // NOT offered in the rail, because bulletin_signals and bulletin_editor_state do not
    // exist in this database — the screen can only ever show an empty board whose four
    // buttons fail on click. It stays reachable by URL and now says "not available yet"
    // instead. The rail points at the radar inbox, which is backed by the applied
    // radar_* tables. Restoring "Work queue" here is part of APPLY BULLETIN TABLES.
    title: "Overview",
    permissions: [P.EDIT_OWN_POST, P.EDIT_ANY_POST],
    items: [
      { label: "Bulletin radar", to: "/bulletin/radar", icon: <Inbox size={ICON_SIZE} />, permissions: [P.EDIT_OWN_POST, P.EDIT_ANY_POST] },
    ],
  },
  {
    title: "Content",
    items: [
      { label: "Dashboard", to: "/dashboard", icon: <LayoutDashboard size={ICON_SIZE} /> },
      { label: "Content", to: "/content", icon: <FileCode size={ICON_SIZE} />, permissions: [P.CREATE_POST, P.EDIT_ANY_POST] },
      { label: "Public bulletins", to: "/bulletins", icon: <Inbox size={ICON_SIZE} />, permissions: [P.CREATE_POST, P.EDIT_OWN_POST, P.EDIT_ANY_POST] },
      { label: "Blog Authors", to: "/blog/authors", icon: <Users size={ICON_SIZE} />, permissions: [P.CREATE_POST] },
      { label: "Messages", to: "/messages", icon: <Mail size={ICON_SIZE} />, permissions: [P.HANDLE_MESSAGES] },
      // S7.1b — the social queue entry appears only when the feature flag is on (the route is
      // not even registered otherwise) and only for a role holding manage_social, which is the
      // same check the RLS policies make. Without it the page is reachable only by URL, which
      // is why the runbook's click-by-click would otherwise dead-end here.
      ...(flagOn("SOCIAL_QUEUE")
        ? [{ label: "Social queue", to: "/social", icon: <Send size={ICON_SIZE} />, permissions: [P.MANAGE_SOCIAL] }]
        : []),
    ],
  },
  {
    // U2 step 1 / Phase Y: every exam-shaped list in one group, moved out of "Content" with
    // NOTHING else changed — same labels, same paths, same icons, same permission slugs, same
    // order. No route was added, renamed or redirected, and no list component was touched. The
    // real consolidation (one "Exam records" page with pillar chips, plus "Vacancy listings") is
    // step 2 of the U2 plan and is deliberately NOT part of this change.
    title: "Sarkari Naukri",
    items: [
      { label: "Entrance Exams", to: "/entrance-exams", icon: <GraduationCap size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      { label: "Govt Exams", to: "/govt-exam", icon: <ClipboardList size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      { label: "Govt Vacancy Exams", to: "/govt-vacancy", icon: <Shield size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      { label: "Board Exams", to: "/board-exams", icon: <BookOpen size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      { label: "University Exams", to: "/university-exams", icon: <Building2 size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      // S3.2 / D6 — verification triage: every unverified exam, soonest first.
      { label: "Needs Verification", to: "/needs-verification", icon: <ShieldCheck size={ICON_SIZE} />, permissions: [P.CREATE_EXAM, P.EDIT_ANY_EXAM] },
      // Renamed from "Vacancy Pages" (Phase Y). The path, the icon and the permission set are
      // unchanged: this is still the editor for `sarkari_naukri`, the 361 rows the public site
      // serves at /sarkari-naukri/{slug}.
      { label: "Vacancy listings", to: "/vacancies", icon: <Briefcase size={ICON_SIZE} />, permissions: [P.CREATE_POST, P.EDIT_ANY_POST, P.EDIT_OWN_POST] },
    ],
  },
  {
    title: "Structure",
    permissions: [P.MANAGE_CATEGORIES, P.MANAGE_MENUS, P.MANAGE_PAGES],
    items: [
      { label: "Categories", to: "/categories", icon: <Tag size={ICON_SIZE} />, permissions: [P.MANAGE_CATEGORIES] },
      { label: "Taxonomy", to: "/navigation", icon: <Navigation size={ICON_SIZE} />, permissions: [P.MANAGE_MENUS] },
      { label: "Menu Manager", to: "/menus", icon: <Link2 size={ICON_SIZE} />, permissions: [P.MANAGE_MENUS] },
      { label: "Pages", to: "/pages", icon: <FileText size={ICON_SIZE} />, permissions: [P.MANAGE_PAGES] },
    ],
  },
  {
    title: "Media",
    items: [
      { label: "Media Library", to: "/media", icon: <Image size={ICON_SIZE} />, permissions: [P.UPLOAD_MEDIA] },
    ],
  },
  {
    title: "Ad Manager",
    permissions: [P.MANAGE_ADS, P.VIEW_OWN_ADS, P.MANAGE_AD_ZONES],
    items: [
      { label: "Ad Dashboard", to: "/ads", icon: <BarChart2 size={ICON_SIZE} />, permissions: [P.MANAGE_ADS, P.VIEW_OWN_ADS] },
      { label: "Campaigns", to: "/ads/campaigns", icon: <Megaphone size={ICON_SIZE} />, permissions: [P.MANAGE_ADS, P.VIEW_OWN_ADS] },
      { label: "Ad Creatives", to: "/ads/creatives", icon: <Palette size={ICON_SIZE} />, permissions: [P.MANAGE_ADS] },
      { label: "Ad Zones", to: "/ads/zones", icon: <MapPin size={ICON_SIZE} />, permissions: [P.MANAGE_AD_ZONES] },
      { label: "Reports", to: "/ads/reports", icon: <TrendingUp size={ICON_SIZE} />, permissions: [P.MANAGE_ADS] },
    ],
  },
  {
    title: "Users",
    permissions: [P.MANAGE_USERS],
    items: [
      { label: "User Management", to: "/users", icon: <Users size={ICON_SIZE} />, permissions: [P.MANAGE_USERS] },
    ],
  },
  {
    title: "System",
    permissions: [P.MANAGE_SETTINGS, P.VIEW_AUDIT_LOG],
    items: [
      { label: "Settings", to: "/settings", icon: <Settings size={ICON_SIZE} />, permissions: [P.MANAGE_SETTINGS] },
      { label: "Audit Log", to: "/audit", icon: <ClipboardList size={ICON_SIZE} />, permissions: [P.VIEW_AUDIT_LOG] },
    ],
  },
];

const ROLE_BADGE_COLORS: Record<string, string> = {
  "super-admin": "bg-purple-500/20 text-purple-300",
  admin:          "bg-blue-500/20 text-blue-300",
  editor:         "bg-green-500/20 text-green-300",
  author:         "bg-yellow-500/20 text-yellow-300",
  advertiser:     "bg-orange-500/20 text-orange-300",
};

export function Sidebar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { sidebarOpen, setSidebarOpen } = useMobileNav();
  // "new" count badge on the Messages item (P3-1). Real query, fail-soft 0.
  const newMessages = useNewMessageCount();

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const userInitial = user?.profile.name?.[0]?.toUpperCase() ?? "?";
  const roleSlug = user?.profile.roleSlug ?? "author";
  const permissions = user?.profile.permissions ?? [];

  const canSeeItem = (item: NavItem) => canSeeItemWith(permissions, item);

  const canSeeGroup = (group: NavGroup) => canSeeGroupWith(permissions, group);

  return (
    <aside className={cn(
      "fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-[#0F172A] transition-transform duration-200",
      // Mobile: hidden by default, slides in when open
      sidebarOpen ? "translate-x-0" : "-translate-x-full",
      // Desktop: always visible
      "lg:translate-x-0 lg:z-20"
    )}>
      {/* Logo + mobile close */}
      <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-sm font-bold text-white">
            IE
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">IndianExamInfo</p>
            <p className="text-xs text-slate-400">CMS</p>
          </div>
        </div>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden rounded p-1 text-slate-400 hover:text-white hover:bg-white/10"
          aria-label="Close menu"
        >
          <X size={18} />
        </button>
      </div>

      {/* Nav — `min-h-0` is the fix for the clipped list (P2 item 18): a flex item's
          default min-height is its CONTENT height, so `flex-1 overflow-y-auto` alone
          never actually scrolls — the list grew past the viewport and the last group
          (and the footer) were pushed off screen. With min-height: 0 the nav takes the
          space between the header and the footer and scrolls inside it. */}
      <nav className="min-h-0 flex-1 overflow-y-auto py-4 px-2" data-testid="sidebar-nav">
        {NAV_GROUPS.map((group) => {
          if (!canSeeGroup(group)) return null;
          const visibleItems = group.items.filter(canSeeItem);
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title} className="mb-5">
              <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {group.title}
              </p>
              {visibleItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/dashboard"}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2.5 rounded px-2 py-1.5 text-sm transition-colors",
                      isActive
                        ? "bg-white/10 text-white"
                        : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                    )
                  }
                >
                  {item.icon}
                  {item.label}
                  {item.to === "/messages" && newMessages > 0 && (
                    <span className="ml-auto rounded-full bg-blue-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                      {newMessages > 99 ? "99+" : newMessages}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="border-t border-white/10 p-3 space-y-2">
        {/* View Site */}
        <a
          href={SITE.frontendUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-400 hover:bg-white/5 hover:text-slate-200 transition-colors"
        >
          <ExternalLink size={12} />
          View Site
        </a>

        {/* User info */}
        <div className="flex items-center gap-2 px-2 py-1">
          <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-slate-600 text-xs font-semibold text-white">
            {user?.profile.avatar ? (
              <img src={user.profile.avatar} alt="" className="h-full w-full rounded-full object-cover" />
            ) : userInitial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-white">{user?.profile.name}</p>
            <span className={cn("inline-block rounded px-1 py-0 text-[10px] font-medium", ROLE_BADGE_COLORS[roleSlug] ?? "bg-white/10 text-white/60")}>
              {user?.profile.roleName}
            </span>
          </div>
          <button
            onClick={handleSignOut}
            title="Sign out"
            className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white transition-colors"
          >
            <LogOut size={14} />
          </button>
        </div>

        {/* Build stamp — answers "which commit is deployed?" at a glance. The dot
            is green only when this build is exactly origin/main; any other colour
            means caution (ahead/behind/dirty/unknown). Hover for the build time
            and the full sync state. */}
        <div
          className="flex items-center gap-1.5 px-2 pt-0.5 text-[10px] text-slate-500"
          title={`Build ${BUILD_INFO.sha}\n${formatBuildTime(BUILD_INFO.time) || "build time unknown"}\n${buildSyncLabel(BUILD_INFO.sync).text}`}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              buildSyncLabel(BUILD_INFO.sync).ok ? "bg-green-500" : "bg-amber-500"
            )}
            aria-hidden
          />
          <span className="font-mono">{BUILD_INFO.sha}</span>
          {!buildSyncLabel(BUILD_INFO.sync).ok && (
            <span className="truncate">· {buildSyncLabel(BUILD_INFO.sync).text}</span>
          )}
        </div>
      </div>
    </aside>
  );
}
