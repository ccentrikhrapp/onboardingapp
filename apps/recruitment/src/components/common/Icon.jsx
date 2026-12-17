// Google's Material Symbols (an outlined icon font — see index.html for the
// stylesheet link) in place of Lucide. The external API is unchanged
// (`<Icon name="X" size={16} />`) so none of this app's ~70 call sites
// needed to change — only this file's internals and the name map below.
const NAME_MAP = {
  LayoutDashboard: 'dashboard', User: 'person', UserRound: 'person', Users: 'group',
  Briefcase: 'work', FileText: 'description', CalendarDays: 'calendar_month',
  Files: 'folder_copy', FileCheck: 'task', FileCheck2: 'fact_check',
  UserRoundCheck: 'how_to_reg', Search: 'search', SlidersHorizontal: 'tune',
  Plus: 'add', Pencil: 'edit', Trash2: 'delete', Upload: 'upload', UploadCloud: 'cloud_upload',
  Download: 'download', CheckCircle2: 'check_circle', XCircle: 'cancel', RotateCcw: 'undo',
  Bell: 'notifications', CircleUserRound: 'account_circle', Settings: 'settings',
  ArrowLeft: 'arrow_back', ArrowRight: 'arrow_forward', ArrowUp: 'arrow_upward',
  ArrowDown: 'arrow_downward', ArrowUpRight: 'north_east', MoreHorizontal: 'more_horiz',
  Eye: 'visibility', EyeOff: 'visibility_off', Clock3: 'schedule', MapPin: 'location_on',
  Mail: 'mail', Phone: 'call', Lock: 'lock', CircleDot: 'radio_button_checked', Circle: 'circle',
  Check: 'check', X: 'close', ChevronLeft: 'chevron_left', ChevronRight: 'chevron_right',
  ChevronDown: 'expand_more', ChevronUp: 'expand_less', Menu: 'menu', History: 'history',
  Sparkles: 'auto_awesome', AlertCircle: 'error', AlertTriangle: 'warning', Info: 'info',
  Inbox: 'inbox', Hash: 'tag', Video: 'videocam', CalendarPlus: 'event', CalendarCheck: 'event_available',
  ClipboardCheck: 'assignment_turned_in', ClipboardList: 'assignment', Route: 'route',
  LogOut: 'logout', SearchX: 'search_off', UserX: 'person_off', Send: 'send', Save: 'save',
  Building2: 'apartment', BadgeCheck: 'verified', GraduationCap: 'school', Wallet: 'account_balance_wallet',
  Rocket: 'rocket_launch', Sparkle: 'auto_awesome', RefreshCw: 'refresh', TrendingUp: 'trending_up',
  Zap: 'bolt', Activity: 'monitor_heart', CalendarClock: 'schedule', ListChecks: 'checklist',
  Target: 'track_changes', Home: 'home', LifeBuoy: 'support', Moon: 'dark_mode',
  MessageSquare: 'chat', Lightbulb: 'lightbulb', Play: 'play_arrow', Square: 'crop_square',
  Bot: 'smart_toy', ShieldCheck: 'verified_user', Globe: 'public', UserPlus: 'person_add',
  UserCheck: 'how_to_reg', StickyNote: 'sticky_note_2', MessagesSquare: 'forum',
  UserRoundCog: 'manage_accounts', Flag: 'flag', ArrowRightLeft: 'swap_horiz',
  ArchiveRestore: 'unarchive', Archive: 'archive', BellRing: 'notifications_active',
  UsersRound: 'groups', Snowflake: 'ac_unit', List: 'list', Kanban: 'view_kanban',
  Calendar: 'calendar_month', Paperclip: 'attach_file', LayoutGrid: 'grid_view',
  Trophy: 'emoji_events',
  ArrowUpDown: 'unfold_more',
  Maximize: 'fullscreen', Minimize: 'fullscreen_exit',
  ZoomIn: 'zoom_in', ZoomOut: 'zoom_out',
};

/**
 * Render a Material Symbols icon by its old Lucide name, e.g.
 * <Icon name="CheckCircle2" size={16} /> — kept the same name set so no
 * caller needed to change. Color comes from CSS `color` (inherits from the
 * surrounding text, same as every call site already relied on with Lucide's
 * currentColor default). Falls back to a generic icon for an unknown name.
 */
export default function Icon({ name, size = 16, style, ...rest }) {
  const ligature = NAME_MAP[name] || 'help';
  return (
    <span
      className="material-symbols-outlined"
      style={{ fontSize: size, width: size, height: size, ...style }}
      aria-hidden={rest['aria-label'] ? undefined : true}
      {...rest}
    >
      {ligature}
    </span>
  );
}
