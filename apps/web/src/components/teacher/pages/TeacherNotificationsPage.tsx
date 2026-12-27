// src/components/teacher/pages/TeacherNotificationsPage.tsx
import { CourseReminderPreferenceCard } from "@/components/notification/CourseReminderPreferenceCard";
import { NotificationHistory } from "@/components/notification/notification-history/NotificationHistory";

export function TeacherNotificationsPage() {
  return (
    <div className="">
      <div className="p-4">
        <CourseReminderPreferenceCard />
      </div>
      <NotificationHistory />
    </div>
  );
}

