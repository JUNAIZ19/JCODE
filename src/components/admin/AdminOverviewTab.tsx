import React, { useMemo } from 'react';
import {
  Activity,
  Flag,
  HardDrive,
  Lock,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  MessagesSquare,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppInvite, CallRecord, Channel, Chat, CloudFile, Contact, Report, UserPublic } from '../../types/chat';
import { formatFileSize } from '../../lib/uploadMedia';
import {
  build30DayGrowthSeries,
  buildResourceBreakdownSeries,
  computeAdminOverviewMetrics,
} from '../../lib/adminConsole';

interface AdminOverviewTabProps {
  users: UserPublic[];
  onlineIds: Set<string>;
  chats: Chat[];
  calls: CallRecord[];
  channels: Channel[];
  reports: Report[];
  invites: AppInvite[];
  contacts: Contact[];
  allFiles?: CloudFile[];
  wsConnected: boolean;
  onMeasurePing?: () => void;
  firestorePingMs?: number | null;
  pingLoading?: boolean;
  onNavigateTab: (tab: 'users' | 'groups' | 'safety' | 'gmails') => void;
}

export function AdminOverviewTab({
  users,
  onlineIds,
  chats,
  calls,
  channels,
  reports,
  invites,
  contacts,
  allFiles = [],
  wsConnected,
  onMeasurePing,
  firestorePingMs,
  pingLoading = false,
  onNavigateTab,
}: AdminOverviewTabProps) {
  const metrics = useMemo(
    () =>
      computeAdminOverviewMetrics({
        users,
        onlineIds,
        chats,
        calls,
        channels,
        reports,
        invites,
        contacts,
      }),
    [users, onlineIds, chats, calls, channels, reports, invites, contacts]
  );

  const growthSeries = useMemo(
    () => build30DayGrowthSeries({ users, calls, chats, days: 30 }),
    [users, calls, chats]
  );

  const resourceSeries = useMemo(() => buildResourceBreakdownSeries(metrics), [metrics]);

  const storageSummary = useMemo(() => {
    const totals = { image: 0, video: 0, audio: 0, document: 0 };
    let totalBytes = 0;
    let firebaseFiles = 0;
    for (const f of allFiles) {
      totalBytes += f.size || 0;
      if (f.category in totals) totals[f.category] += f.size || 0;
      if (f.provider === 'firebase') firebaseFiles += 1;
    }
    return { totals, totalBytes, firebaseFiles, fileCount: allFiles.length };
  }, [allFiles]);

  const kpis = [
    {
      label: 'Active Users (24h)',
      value: metrics.dauCount,
      sub: `${metrics.onlineCount} online now`,
      icon: <Activity className="w-4 h-4 text-[#00a884]" />,
      accent: 'bg-[#00a884]/10',
      onClick: () => onNavigateTab('users'),
    },
    {
      label: 'Monthly Active (30d)',
      value: metrics.mauCount,
      sub: `${metrics.totalUsers} registered · ${metrics.verifiedUsers} verified`,
      icon: <Users className="w-4 h-4 text-sky-500" />,
      accent: 'bg-sky-500/10',
      onClick: () => onNavigateTab('users'),
    },
    {
      label: 'Groups & Communities',
      value: metrics.totalGroups,
      sub: `${metrics.frozenGroups} frozen · ${metrics.totalDirectChats} direct chats`,
      icon: <MessagesSquare className="w-4 h-4 text-indigo-500" />,
      accent: 'bg-indigo-500/10',
      onClick: () => onNavigateTab('groups'),
    },
    {
      label: 'Active Calls',
      value: metrics.activeCalls,
      sub: `${metrics.callsLast24h} calls in last 24h`,
      icon: <PhoneCall className="w-4 h-4 text-emerald-500" />,
      accent: 'bg-emerald-500/10',
    },
    {
      label: 'Open Reports',
      value: metrics.openReports,
      sub: `${metrics.suspendedUsers} suspended · ${metrics.bannedUsers} banned`,
      icon: <Flag className="w-4 h-4 text-amber-500" />,
      accent: 'bg-amber-500/10',
      onClick: () => onNavigateTab('safety'),
    },
    {
      label: 'Pending Invites',
      value: metrics.pendingInvites,
      sub: `${metrics.totalChannels} channels · ${metrics.totalContacts} contacts`,
      icon: <ShieldCheck className="w-4 h-4 text-teal-500" />,
      accent: 'bg-teal-500/10',
      onClick: () => onNavigateTab('gmails'),
    },
  ];

  const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return (
    <div className="space-y-5">
      {/* Privacy Notice Banner */}
      <div className="rounded-2xl border border-[#00a884]/25 bg-[#00a884]/8 px-4 py-3 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 text-[#008069] dark:text-[#25d366] flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold text-neutral-900 dark:text-[#e9edef]">
            End-to-End Privacy Enforced
          </div>
          <p className="text-[11px] text-neutral-600 dark:text-[#aebac1]">
            All analytics and moderation tools operate strictly on live workspace metadata. Private 1-on-1 and group message contents are never exposed to administrators.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            disabled={!kpi.onClick}
            className={`text-left rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 transition-colors ${
              kpi.onClick ? 'hover:border-[#00a884]/40 cursor-pointer' : 'cursor-default'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-neutral-500 dark:text-[#8696a0]">
                  {kpi.label}
                </div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-neutral-900 dark:text-[#e9edef]">
                  {kpi.value.toLocaleString()}
                </div>
              </div>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${kpi.accent}`}>
                {kpi.icon}
              </div>
            </div>
            <div className="mt-2 text-[11px] text-neutral-500 dark:text-[#8696a0] tabular-nums">
              {kpi.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Real Cloud Storage Vault Summary */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#00a884]/12 text-[#00a884] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-neutral-500 dark:text-[#8696a0]">
              Cloud Storage Vault Usage
            </div>
            <div className="text-lg font-bold tabular-nums text-neutral-900 dark:text-[#e9edef]">
              {formatFileSize(storageSummary.totalBytes)}
              <span className="ml-2 text-xs font-normal text-neutral-500 dark:text-[#8696a0]">
                {storageSummary.fileCount} files ({storageSummary.firebaseFiles} cloud)
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 tabular-nums">
            Images: <span className="font-semibold">{formatFileSize(storageSummary.totals.image)}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 tabular-nums">
            Videos: <span className="font-semibold">{formatFileSize(storageSummary.totals.video)}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 tabular-nums">
            Audio: <span className="font-semibold">{formatFileSize(storageSummary.totals.audio)}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-purple-500/10 text-purple-700 dark:text-purple-300 tabular-nums">
            Docs: <span className="font-semibold">{formatFileSize(storageSummary.totals.document)}</span>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* 30-Day Growth & Activity Line Chart */}
        <div className="xl:col-span-2 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                30-Day Workspace Activity
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                New user registrations, chats created, and call sessions over the last 30 days
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-[#8696a0] shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#00a884]" /> Users
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Chats
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Calls
              </span>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthSeries} margin={{ top: 5, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#8696a0' }}
                  interval={4}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#8696a0' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#202c33',
                    border: '1px solid #2a3942',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#e9edef',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="users"
                  name="New Users"
                  stroke="#00a884"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="chats"
                  name="New Chats"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="calls"
                  name="Calls"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Resource Distribution Bar Chart */}
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              Workspace Entities
            </h2>
            <p className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
              Live record counts across collections
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceSeries} margin={{ top: 5, right: 8, left: -18, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#8696a0' }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#8696a0' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#202c33',
                    border: '1px solid #2a3942',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#e9edef',
                  }}
                />
                <Bar dataKey="count" name="Records" fill="#00a884" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live System Status Widget */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111b21] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
              System Health &amp; Connectivity
            </h2>
            <p className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
              Real-time browser, WebSocket signaling, and Firestore response metrics
            </p>
          </div>
          {onMeasurePing && (
            <button
              type="button"
              disabled={pingLoading}
              onClick={onMeasurePing}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-[#202c33] text-xs font-medium text-neutral-700 dark:text-[#e9edef] inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pingLoading ? 'animate-spin' : ''}`} />
              Ping DB
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {wsConnected ? (
                <Wifi className="w-4 h-4 text-emerald-500" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-500" />
              )}
              <div>
                <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef]">
                  WebSocket Signaling
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                  Presence &amp; WebRTC relay
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                wsConnected
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {wsConnected ? 'Connected' : 'Reconnecting'}
            </span>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef]">
                Firestore Database
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                {firestorePingMs !== null && firestorePingMs !== undefined
                  ? `Round-trip ping: ${firestorePingMs} ms`
                  : 'Click "Ping DB" to measure latency'}
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
              {firestorePingMs !== null && firestorePingMs !== undefined
                ? `${firestorePingMs} ms`
                : 'Live'}
            </span>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#1a252b] p-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-neutral-900 dark:text-[#e9edef]">
                Client Network &amp; Rules
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-[#8696a0]">
                Immutable audit logs active
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                isBrowserOnline
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/15 text-red-700 dark:text-red-300'
              }`}
            >
              {isBrowserOnline ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
