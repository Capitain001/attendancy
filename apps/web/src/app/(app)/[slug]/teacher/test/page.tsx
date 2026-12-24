// src/app/(app)/[slug]/teacher/test/page.tsx
import TeacherSessionPage from '@/components/session/TeacherSessionPage'
import { getCurrentTeacherId } from '@/services/teacher'


export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const teacherId = await getCurrentTeacherId()

  if (!teacherId) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-foreground">Profil enseignant introuvable</p>
      </div>
    )
  }
  return (
    <div>
      <TeacherSessionPage teacherId={teacherId} closingBasePath={`/${encodeURIComponent(slug)}/teacher/closing`} />
    </div>
  )
}
