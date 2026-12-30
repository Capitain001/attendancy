// src/components/teacher/pages/TeacherNotificationsPage.tsx
import { NotificationHistory } from "@/components/notification/notification-history/NotificationHistory";
import { NotificationListHeader } from "@/components/notification/notification-history/list-header";

export function TeacherNotificationsPage() {
  return <NotificationHistory header={<NotificationListHeader />} />;
}
