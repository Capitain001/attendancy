// src/services/notification/server.ts

export {
  createInvitationNotification,
  upsertInvitationNotification,
  setInvitationNotificationStatus,
} from "./database/notification.mutations";

export { type NotificationPayload } from "./types";

export {
  onScheduleEvent,
  dispatchSessionReminders,
  isConfirmedSchedule,
  type ScheduleNotifyBefore,
  type ScheduleNotifyParams,
} from "./events";

export {
  sendPushNotificationToUserById,
  sendPushNotificationToUserById as sendPushNotificationById,
} from "./push";
export { getAttendanceStatusMessage } from './messages/session.messages'
