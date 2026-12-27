// src/lib/rpc/actions.ts
// apps/web/src/lib/rpc/actions.ts
import {
  getSchedulesAction,
  createScheduleAction,
  updateScheduleAction,
  deleteScheduleAction,
  restoreScheduleAction,
  getScheduleDaysAction,
  getTeacherSchedulesAction,
  getTeacherDailyScheduleAction,
  getTeacherNextScheduleAction,
} from "@/services/schedule";
import { getStudentScheduleAction } from "@/services/student";
import {
  getPlanningResourcesAction,
  getOrgPlanningResourcesAction,
  checkConflictsAction,
  checkAvailabilityAction,
} from "@/services/planning";
import { getClassesAction, getPersonalClassesAction } from "@/services/class";
import { registerDeviceAction, endSessionAction, setPushTokenAction } from "@/services/device";
import {
  getCurrentUserAction,
  signupPersonalDesktopAction,
} from "@/services/auth";
import {
  getNotifications,
  getUnread,
  getUnreadCount,
  markNotificationAsRead,
  markAllRead,
  deleteNotification,
  getCourseReminderPreferenceAction,
  updateCourseReminderPreferenceAction,
  notifyChannelMembersAction,
} from "@/services/notification";
import {
  getMessagesAction,
  getOlderMessagesAction,
  createMessageAction,
  createRelayedMessagesAction,
  getBridgeMessagesAction,
  updateMessageAction,
  removeMessageAction,
} from "@/services/message";
import {
  startSessionAction,
  completeSessionAction,
  generateTokenAction,
  getTeacherPastSessionsAction,
  getSessionReportAction,
} from "@/services/session";
import {
  getScheduleAttendancesAction,
  confirmAttendanceAction,
  confirmAllAttendancesAction,
  getScheduleClosingRosterAction,
} from "@/services/attendance";
import {
  getChannelMuteByUserAction,
  updateChannelMuteByUserAction,
} from "@/services/channel-member";
import {
  getChannelsAction,
  getChannelAction,
  createChannelAction,
  updateChannelAction,
  removeChannelAction,
} from "@/services/channel";

// les server action sont réexportées côté frontend sous une couche d'API,
// on conserve le même typage et la même syntaxe bien que le moteur fasse un appel réseau
// ce qui facilite la réutilisation des composants et hooks partagés.

export const ACTIONS = {
  getSchedulesAction,
  createScheduleAction,
  updateScheduleAction,
  deleteScheduleAction,
  restoreScheduleAction,
  getScheduleDaysAction,
  getTeacherSchedulesAction,
  getTeacherDailyScheduleAction,
  getTeacherNextScheduleAction,
  getStudentScheduleAction,
  getPlanningResourcesAction,
  getOrgPlanningResourcesAction,
  checkConflictsAction,
  checkAvailabilityAction,
  getClassesAction,
  getPersonalClassesAction,
  registerDeviceAction,
  endSessionAction,
  setPushTokenAction,
  getCurrentUserAction,
  signupPersonalDesktopAction,
  getNotifications,
  getUnread,
  getUnreadCount,
  markNotificationAsRead,
  markAllRead,
  deleteNotification,
  getCourseReminderPreferenceAction,
  updateCourseReminderPreferenceAction,
  notifyChannelMembersAction,
  getMessagesAction,
  getOlderMessagesAction,
  createMessageAction,
  createRelayedMessagesAction,
  getBridgeMessagesAction,
  updateMessageAction,
  removeMessageAction,
  startSessionAction,
  completeSessionAction,
  generateTokenAction,
  getTeacherPastSessionsAction,
  getSessionReportAction,
  getScheduleAttendancesAction,
  confirmAttendanceAction,
  confirmAllAttendancesAction,
  getScheduleClosingRosterAction,
  getChannelMuteByUserAction,
  updateChannelMuteByUserAction,
  getChannelsAction,
  getChannelAction,
  createChannelAction,
  updateChannelAction,
  removeChannelAction,
} as const;
