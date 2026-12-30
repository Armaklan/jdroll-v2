export type DefaultEditorMode = 'wysiwyg' | 'markdown';

export interface User {
  id: number;
  username: string;
  mail: string;
  avatar: string;
  description: string;
  profil: number;
  titre: string;
  subscribe_date: string;
  birthDate?: string | null;
  defaultEditor?: DefaultEditorMode;
  notif_mp?: number;
  notif_inscription?: number;
  notif_perso?: number;
  notif_message?: number;
  notif_chat?: number;
  mail_mp?: number;
  mail_inscription?: number;
  mail_perso?: number;
  mail_message?: number;
  mail_chat?: number;
}

export interface UserWithPassword extends User {
  password?: string;
}

export interface ProfileCampaign {
  id: number;
  name: string;
  isArchived: boolean;
}

export interface PublicUserProfile {
  id: number;
  username: string;
  avatar: string;
  description: string;
  titre: string;
  profil: number;
  subscribeDate: string | null;
  birthDate?: string | null;
  lastActionDate: string | null;
  currentAbsences: Absence[];
  masteredCampaigns: ProfileCampaign[];
  playedCampaigns: ProfileCampaign[];
}

export interface HomeUserSummary {
  id: number;
  username: string;
  avatar: string;
  profil: number;
  subscribeDate?: string | null;
  birthDate?: string | null;
}

export interface MemberSummary {
  id: number;
  username: string;
  avatar: string;
  profil: number;
  titre: string;
  subscribeDate: string | null;
  lastActionDate: string | null;
}

export interface HomeCommunityStats {
  latestRegistrations: HomeUserSummary[];
  upcomingBirthdays: HomeUserSummary[];
}

export interface CreateUserData {
  username: string;
  mail: string;
  passwordHash: string;
  avatar?: string;
  description?: string;
  profil?: number;
  titre?: string;
}

export interface UpdateUserProfileData {
  mail?: string;
  avatar?: string;
  description?: string;
  titre?: string;
  birthDate?: string | null;
  defaultEditor?: DefaultEditorMode;
}

export interface NotificationSettings {
  notif_mp?: number;
  notif_inscription?: number;
  notif_perso?: number;
  notif_message?: number;
  notif_chat?: number;
  mail_mp?: number;
  mail_inscription?: number;
  mail_perso?: number;
  mail_message?: number;
  mail_chat?: number;
}

export interface JWTPayload {
  id: number;
  username: string;
  mail: string;
  profil: number;
}

export interface CampaignSummary {
  id: number;
  name: string;
  mjId: number;
  mjUsername: string;
  mjAvatar?: string;
  mjProfil?: number;
  nbJoueurs: number;
  nbJoueursActuel: number;
  banniere: string;
  banniereForum?: string | null;
  systeme: string;
  univers: string;
  description: string;
  statut: number;
  isArchived: boolean;
  isRecrutementOpen: boolean;
  rythme?: number;
  rp?: number;
  isMultiCharacter?: boolean;
  userRole?: 'mj' | 'player' | 'observer';
  isAssistantMj?: boolean;
  isObserving?: boolean;
  isPending?: boolean;
  characterName?: string | null;
  characterAvatar?: string | null;
  dialogueColor?: string | null;
  penseeColor?: string | null;
  rp1Color?: string | null;
  rp2Color?: string | null;
  quoteColor?: string | null;
  sidebarColor?: string | null;
  oddLineColor?: string | null;
  evenLineColor?: string | null;
  textColor?: string | null;
  linkColor?: string | null;
  linkSidebarColor?: string | null;
  hr?: string | null;
  width?: string | null;
  defaultDice?: string | null;
  defaultPersoId?: number | null;
  template?: string | null;
  templateHtml?: string | null;
  templateImg?: string | null;
  templateFields?: string | null;
  widgets?: string | null;
  sidebarText?: string | null;
  sheetMode?: string | null;
  sheetDefinition?: string | null;
  sheetPages?: string | null;
  hasUnread?: boolean;
  hasAlert?: boolean;
}

export type CampaignRole = 'all' | 'master' | 'player' | 'observer';

export interface MyCampaignsFilter {
  role: CampaignRole;
  includeArchived: boolean;
}

export interface ForumLastPost {
  id: number;
  createDate: string;
  userId: number;
  username: string;
  userAvatar?: string;
  userProfil?: number;
  persoId?: number | null;
}

export interface TopicUserSummary {
  id: number;
  username: string;
  avatar?: string;
  profil?: number;
}

export interface ForumTopicSummary {
  id: number;
  sectionId: number;
  title: string;
  stickable: boolean;
  isPrivate: number | boolean;
  isClosed: boolean;
  ordre: number;
  postsCount: number;
  lastPost?: ForumLastPost | null;
  isRead: boolean;
  canReadUsers?: TopicUserSummary[];
}

export interface ForumSectionSummary {
  id: number;
  campagneId: number | null;
  title: string;
  ordre: number;
  defaultCollapse: boolean;
  banniere?: string;
  topics: ForumTopicSummary[];
}

export interface CampaignForumData {
  campaign: CampaignSummary;
  sections: ForumSectionSummary[];
  pendingParticipants?: CampaignParticipant[];
  currentAbsences?: CampaignPlayerAbsence[];
}

export interface GeneralForumData {
  sections: ForumSectionSummary[];
}

export interface RecentForumTopicSummary extends ForumTopicSummary {
  sectionTitle: string;
}

export interface RecentGeneralTopicsData {
  topics: RecentForumTopicSummary[];
}

export interface ForumPostUser {
  id: number;
  username: string;
  avatar: string;
  profil: number;
  titre?: string;
}

export interface ForumPostPerso {
  id: number;
  userId?: number | null;
  name: string;
  concept?: string;
  avatar?: string;
  publicDescription?: string;
  widgets?: string | null;
}

export interface ForumPost {
  id: number;
  topicId: number;
  content: string;
  createDate: string;
  editor: number;
  user: ForumPostUser;
  perso?: ForumPostPerso | null;
  isRead: boolean;
}

export interface CharacterSummary {
  id: number;
  name: string;
  concept?: string;
  avatar?: string;
  userId?: number | null;
  campagneId: number;
}

export interface RawCampaignCharacterRow {
  id: number;
  userId: number | null;
  userName: string | null;
  userAvatar: string | null;
  userProfil: number | null;
  campagneId: number;
  name: string;
  concept: string | null;
  avatar: string | null;
  publicDescription: string | null;
  privateDescription: string | null;
  technical: string | null;
  statut: number;
  catId: number | null;
  categoryName: string | null;
  persoFields: string | null;
  widgets: string | null;
  sheetValues?: string | null;
}

export interface RawPnjCategoryRow {
  id: number;
  campagneId: number;
  name: string;
  defaultCollapse: number;
}

export interface CampaignCharacter {
  id: number;
  userId: number | null;
  userName?: string | null;
  userAvatar?: string | null;
  userProfil?: number | null;
  campagneId: number;
  name: string;
  concept: string;
  avatar: string;
  publicDescription: string;
  privateDescription?: string;
  technical?: string;
  statut: number;
  catId: number | null;
  categoryName: string;
  isPlayer: boolean;
  persoFields?: string | null;
  widgets?: string | null;
  sheetValues?: string | null;
  templateHtml?: string | null;
  templateImg?: string | null;
  templateFields?: string | null;
  sheetPages?: string | null;
}

export interface CampaignCharacterCategory {
  id: number | null;
  name: string;
  defaultCollapse: boolean;
  characters: CampaignCharacter[];
}

export interface CampaignParticipant {
  id: number;
  username: string;
  avatar: string | null;
  profil?: number;
}

export interface CampaignAssistant {
  userId: number;
  username: string;
  avatar: string | null;
  profil?: number;
}

export interface CampaignCharactersData {
  campaign: CampaignSummary;
  categories: CampaignCharacterCategory[];
}

export interface TopicDraft {
  id: number;
  topicId: number;
  userId: number;
  persoId: number | null;
  content: string;
  editor?: number;
}

export interface TopicDetail {
  id: number;
  sectionId: number;
  sectionTitle: string;
  campagneId: number | null;
  campaignTitle: string;
  title: string;
  stickable: boolean;
  isPrivate: number | boolean;
  isClosed: boolean;
  ordre: number;
  totalPosts: number;
  page: number;
  totalPages: number;
  pageSize: number;
  lastReadPostId: number | null;
  firstUnreadPostId?: number | null;
  allRead?: boolean;
  canPost: boolean;
  userRole?: 'mj' | 'player' | 'user' | null;
  availableCharacters: CharacterSummary[];
  posts: ForumPost[];
  campaign?: CampaignSummary | null;
  canReadUsers?: TopicUserSummary[];
  canReadUserIds?: number[];
  draft?: TopicDraft | null;
  dialogueColor?: string | null;
  penseeColor?: string | null;
  rp1Color?: string | null;
  rp2Color?: string | null;
  quoteColor?: string | null;
  sidebarColor?: string | null;
  oddLineColor?: string | null;
  evenLineColor?: string | null;
  textColor?: string | null;
  linkColor?: string | null;
  linkSidebarColor?: string | null;
}

export interface RawTopicDetail {
  id: number;
  sectionId: number;
  sectionTitle: string;
  campagneId: number | null;
  campaignTitle: string | null;
  title: string;
  stickable: number;
  isPrivate: number;
  isClosed: number;
  ordre: number;
  lastPostId?: number | null;
  dialogueColor?: string | null;
  penseeColor?: string | null;
  rp1Color?: string | null;
  rp2Color?: string | null;
  quoteColor?: string | null;
  sidebarColor?: string | null;
  oddLineColor?: string | null;
  evenLineColor?: string | null;
  textColor?: string | null;
  linkColor?: string | null;
  linkSidebarColor?: string | null;
}

export interface TopicExportData {
  id: number;
  title: string;
  sectionTitle: string;
  campaignTitle: string;
  campagneId: number | null;
  posts: ForumPost[];
}

export interface NotificationItem {
  id: number;
  userId: number;
  title: string;
  content: string;
  url: string;
  type: string;
  targetId: number;
  nb: number;
  lastUpdate: string;
}

export interface RawNotificationRow {
  id: number;
  user_id: number;
  title: string;
  content: string;
  url: string | null;
  type: string | null;
  target_id: number | null;
  nb: number;
  last_update: string;
}

export interface MessageRecipient {
  id: number;
  username: string;
  avatar?: string | null;
  profil?: number;
  statut: number; // 0 = unread, 1 = read, 2 = deleted from inbox
  isRead: boolean;
}

export interface InboxMessageSummary {
  id: number;
  fromId: number;
  fromUsername: string;
  fromAvatar?: string | null;
  fromProfil?: number;
  title: string;
  time: string;
  statut: number;
  isRead: boolean;
  recipients?: MessageRecipient[];
}

export interface SentMessageSummary {
  id: number;
  fromId: number;
  fromUsername: string;
  fromProfil?: number;
  title: string;
  time: string;
  statut: number;
  recipients: MessageRecipient[];
  isRead: boolean; // true if all recipients have read it (statut >= 1)
}

export interface MessageDetail {
  id: number;
  fromId: number;
  fromUsername: string;
  fromAvatar?: string | null;
  fromProfil?: number;
  title: string;
  content: string;
  time: string;
  statut: number;
  recipients: MessageRecipient[];
  isSender: boolean;
  isRead: boolean;
}

export interface Note {
  id: number;
  campaignId: number;
  userId: number;
  content: string;
  lastUpdate?: string;
}

export interface RawNoteRow {
  id: number;
  campagne_id: number;
  user_id: number;
  content: string;
  last_update: string;
}

export interface CampaignNotesData {
  campaign: CampaignSummary | null;
  notes: Note[];
}

export type CampaignNoteData = CampaignNotesData;

export interface Absence {
  id: number;
  userId: number;
  beginDate: string;
  endDate: string;
  commentaire: string | null;
}

export interface RawAbsenceRow {
  id: number;
  user_id: number;
  begin_date: Date | string | null;
  end_date: Date | string | null;
  commentaire: string | null;
}

export interface CampaignPlayerAbsence extends Absence {
  username: string;
  isMj: boolean;
}

export interface CarteMarkerPopup {
  name?: string;
  text?: string;
  image?: string;
  [key: string]: any;
}

export interface CarteMarker {
  type: 'perso' | 'custom' | string;
  id: string | number;
  position: [number, number];
  popup?: CarteMarkerPopup | any[];
}

export interface CarteConfig {
  markers?: CarteMarker[];
  tabReduce?: boolean;
  [key: string]: any;
}

export interface CarteSummary {
  id: number;
  campagneId: number;
  name: string;
  description: string;
  image: string;
  published: boolean;
}

export interface CarteDetail {
  id: number;
  campagneId: number;
  name: string;
  description: string;
  image: string;
  published: boolean;
  config: CarteConfig;
  personnages: Array<{
    id: number;
    name: string;
    avatar?: string | null;
    userId: number | null;
    is_current_user: boolean;
  }>;
  isMj: boolean;
  mjId?: number;
}

export interface RawCarteRow {
  id: number;
  campagne_id: number;
  name: string | null;
  description: string | null;
  image: string | null;
  published: number | null;
  config: string | null;
  mj_id?: number | null;
}

export interface ChatMessage {
  id: number;
  username: string;
  userAvatar?: string | null;
  userProfil?: number;
  time: string;
  message: string;
  to: string;
  to_username: string;
}

export interface FeatureFlip {
  id: number;
  name: string;
  description: string | null;
  enabled: boolean;
}

export interface SendChatMessageInput {
  userId: number;
  username: string;
  message: string;
  to?: string | null;
  to_username?: string | null;
}

export interface ChatConnectedUser {
  id: number;
  username: string;
  avatar?: string;
  profil?: number;
}

export interface CampaignSearchTopicItem {
  id: number;
  title: string;
  sectionId: number;
  sectionTitle: string;
  isPrivate: boolean;
  url: string;
}

export interface CampaignSearchCarteItem {
  id: number;
  name: string;
  description: string;
  image: string | null;
  published: boolean;
  url: string;
}

export interface CampaignSearchCharacterItem {
  id: number;
  name: string;
  concept: string;
  avatar: string | null;
  categoryName: string;
  isPlayer: boolean;
  url: string;
}

export interface CampaignSearchResults {
  topics: CampaignSearchTopicItem[];
  cartes: CampaignSearchCarteItem[];
  characters: CampaignSearchCharacterItem[];
}

export interface Annonce {
  id: number;
  title: string;
  content: string;
  createDate: string;
  endDate: string;
}

export interface RawAnnonceRow {
  id: number;
  title: string;
  content: string;
  create_date: Date | string;
  end_date: Date | string;
}

export const FEEDBACK_STATUSES = ['nouveau', 'planifie', 'rejete', 'cloture'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackSort = 'recent' | 'votes';

export interface FeedbackTag {
  id: number;
  name: string;
  isQuickAccess: boolean;
}

export interface Feedback {
  id: number;
  title: string;
  description: string;
  status: FeedbackStatus;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorAvatar: string;
  authorProfil: number;
  tags: FeedbackTag[];
  votesCount: number;
  hasVoted: boolean;
}

export interface FeedbackListFilters {
  search?: string;
  tagIds?: number[];
  sort?: FeedbackSort;
  includeClosed?: boolean;
}

export interface RawFeedbackRow {
  id: number;
  title: string;
  content: string;
  status: FeedbackStatus;
  user_id: number;
  create_date: Date | string;
  author_username: string;
  author_avatar: string | null;
  author_profil: number;
  vote_count: number | string;
  has_voted: number | boolean;
}

export interface RawFeedbackTagRow {
  id: number;
  name: string;
  is_quick_access: number | boolean;
}

export interface RawFeedbackAssignmentRow extends RawFeedbackTagRow {
  feedback_id: number;
}

export interface FeedbackComment {
  id: number;
  feedbackId: number;
  content: string;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorAvatar: string;
  authorProfil: number;
}

export interface RawFeedbackCommentRow {
  id: number;
  feedback_id: number;
  content: string;
  user_id: number;
  create_date: Date | string;
  author_username: string;
  author_avatar: string | null;
  author_profil: number;
}
